
import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type RentalType = "Daily" | "Monthly";

const RESERVATION_TIMEOUT_MINUTES = 10;
const RESERVATION_TIMEOUT_MS =
  RESERVATION_TIMEOUT_MINUTES * 60 * 1000;

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown error.";
  }
}

// --------------------------------------------------
// ADMIN CLIENT
// --------------------------------------------------

function getAdminSecret(): string | null {
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");

  if (secretKeys) {
    try {
      const parsed = JSON.parse(secretKeys);

      if (typeof parsed === "string") return parsed;
      if (parsed?.default) return parsed.default;
      if (parsed?.service_role) return parsed.service_role;
    } catch {
      // Continue to other environment variables.
    }
  }

  return (
    Deno.env.get("SUPABASE_SECRET_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    null
  );
}

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const secret = getAdminSecret();

  if (!url || !secret) {
    throw new Error(
      "Missing Supabase server credentials. Check your Supabase environment variables.",
    );
  }

  return createClient(url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// --------------------------------------------------
// DATE HELPERS
// --------------------------------------------------

function addRentalDuration(
  startDate: string,
  type: RentalType,
  duration: number,
): string {
  const [year, month, day] = startDate.split("-").map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  const totalDays =
    type === "Daily" ? duration : duration * 30;

  date.setUTCDate(date.getUTCDate() + totalDays);

  return date.toISOString().slice(0, 10);
}

function getPhilippineToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values: Record<string, string> = {};

  for (const part of parts) {
    values[part.type] = part.value;
  }

  return `${values.year}-${values.month}-${values.day}`;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function validRedirect(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      ["https:", "http:"].includes(url.protocol) &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

// --------------------------------------------------
// PAYMONGO RETURN URL
// --------------------------------------------------

function addBookingIdToUrl(
  baseUrl: string,
  bookingId: number,
  result: "success" | "cancelled",
): string {
  const url = new URL(baseUrl);

  url.searchParams.set("booking_id", String(bookingId));
  url.searchParams.set("payment_result", result);

  return url.toString();
}

// --------------------------------------------------
// UPDATE BOOKING STATUS
// --------------------------------------------------

async function updateBookingStatus(
  admin: ReturnType<typeof getAdminClient>,
  bookingId: number,
  status: string,
) {
  const { error } = await admin
    .from("bookings")
    .update({ status })
    .eq("id", bookingId);

  if (error) {
    console.error(
      `Could not update booking ${bookingId} to ${status}:`,
      error.message,
    );
  }
}

// --------------------------------------------------
// EXPIRE OLD PENDING RESERVATIONS
// --------------------------------------------------

async function expireOldPendingReservations(
  admin: ReturnType<typeof getAdminClient>,
  apartmentId: number,
  startDate: string,
  endDate: string,
  excludeBookingId: number | null = null,
): Promise<boolean> {
  const pendingCutoffTime =
    Date.now() - RESERVATION_TIMEOUT_MS;

  const pendingCutoff = new Date(
    pendingCutoffTime,
  ).toISOString();

  let pendingQuery = admin
    .from("bookings")
    .select("id, created_at")
    .eq("apartment_id", apartmentId)
    .eq("status", "pending")
    .lt("start_date", endDate)
    .gt("end_date", startDate);

  if (excludeBookingId !== null) {
    pendingQuery = pendingQuery.neq(
      "id",
      excludeBookingId,
    );
  }

  const { data: pendingBookings, error: pendingError } =
    await pendingQuery;

  if (pendingError) {
    throw new Error(
      `Could not check pending reservations: ${pendingError.message}`,
    );
  }

  if (!pendingBookings?.length) {
    return false;
  }

  const pendingIds = pendingBookings.map(
    (booking) => Number(booking.id),
  );

  const { data: existingPayments, error: paymentError } =
    await admin
      .from("payments")
      .select("booking_id, payment_status")
      .in("booking_id", pendingIds);

  if (paymentError) {
    throw new Error(
      `Could not check reservation payments: ${paymentError.message}`,
    );
  }

  const paymentStatusMap = new Map<number, string>();

  for (const payment of existingPayments || []) {
    paymentStatusMap.set(
      Number(payment.booking_id),
      String(payment.payment_status || "pending").toLowerCase(),
    );
  }

  const terminalStatuses = [
    "failed",
    "cancelled",
    "canceled",
    "expired",
    "payment_failed",
    "payment_setup_failed",
  ];

  let activeReservationFound = false;

  for (const booking of pendingBookings) {
    const id = Number(booking.id);

    const paymentStatus =
      paymentStatusMap.get(id) || "pending";

    const createdAt = new Date(
      booking.created_at,
    ).getTime();

    const isPaid = paymentStatus === "paid";

    const isTerminal = terminalStatuses.includes(
      paymentStatus,
    );

    const isOlderThan10Minutes =
      !Number.isNaN(createdAt) &&
      createdAt < pendingCutoffTime;

    if (isPaid) {
      activeReservationFound = true;
      continue;
    }

    if (!isOlderThan10Minutes && !isTerminal) {
      activeReservationFound = true;
      continue;
    }

    const { data: expiredBooking, error: expireError } =
      await admin
        .from("bookings")
        .update({ status: "expired" })
        .eq("id", id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

    if (expireError) {
      throw new Error(
        `Could not expire booking ${id}: ${expireError.message}`,
      );
    }

    if (expiredBooking && paymentStatus === "pending") {
      const { error: expirePaymentError } = await admin
        .from("payments")
        .update({ payment_status: "expired" })
        .eq("booking_id", id)
        .eq("payment_status", "pending");

      if (expirePaymentError) {
        throw new Error(
          `Could not expire payment for booking ${id}: ${expirePaymentError.message}`,
        );
      }
    }

    console.log("Reservation expired:", id);
  }

  return activeReservationFound;
}

// --------------------------------------------------
// MAIN EDGE FUNCTION
// --------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed." },
      405,
    );
  }

  let admin: ReturnType<typeof getAdminClient> | null = null;
  let bookingId: number | null = null;
  let isExistingBooking = false;
  let paymentSaved = false;

  try {
    // --------------------------------------------------
    // 1. SUPABASE CONFIGURATION
    // --------------------------------------------------

    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    const anonKey =
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

    if (!supabaseUrl || !anonKey) {
      throw new Error(
        "Missing Supabase URL or public API key.",
      );
    }

    // --------------------------------------------------
    // 2. VERIFY AUTHENTICATED USER
    // --------------------------------------------------

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse(
        { error: "Missing authentication token. Please sign in again." },
        401,
      );
    }

    const accessToken = authorization.substring(7);

    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const { data: authData, error: authError } =
      await authClient.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return jsonResponse(
        { error: "Your session is invalid or expired. Please sign in again." },
        401,
      );
    }

    const user = authData.user;

    // --------------------------------------------------
    // 3. PAYMONGO CONFIGURATION
    // --------------------------------------------------

    const paymongoSecret = Deno.env.get(
      "PAYMONGO_SECRET_KEY",
    );

    if (!paymongoSecret) {
      throw new Error(
        "PAYMONGO_SECRET_KEY is not configured in Supabase Secrets.",
      );
    }

    if (!paymongoSecret.startsWith("sk_test_")) {
      throw new Error(
        "The PayMongo secret key must be a Test Mode key beginning with sk_test_.",
      );
    }

    // --------------------------------------------------
    // 4. READ REQUEST BODY
    // --------------------------------------------------

    let body: any;

    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { error: "Invalid JSON request body." },
        400,
      );
    }

    const apartmentId = Number(body?.apartment_id);
    const rentalType = body?.rental_type as RentalType;
    const duration = Number(body?.duration);
    const startDate = body?.start_date;

    const existingBookingId =
      body?.booking_id != null
        ? Number(body.booking_id)
        : null;

    const successUrl = body?.success_url;
    const cancelUrl = body?.cancel_url;

    // --------------------------------------------------
    // 5. VALIDATE REQUEST
    // --------------------------------------------------

    if (
      !Number.isSafeInteger(apartmentId) ||
      apartmentId <= 0
    ) {
      return jsonResponse(
        { error: "Invalid apartment ID." },
        400,
      );
    }

    if (!["Daily", "Monthly"].includes(rentalType)) {
      return jsonResponse(
        { error: "Rental type must be Daily or Monthly." },
        400,
      );
    }

    if (
      !Number.isInteger(duration) ||
      duration <= 0 ||
      duration > 12
    ) {
      return jsonResponse(
        { error: "Rental duration must be between 1 and 12." },
        400,
      );
    }

    if (
      typeof startDate !== "string" ||
      !isValidDate(startDate)
    ) {
      return jsonResponse(
        { error: "Invalid start date. Expected YYYY-MM-DD." },
        400,
      );
    }

    if (
      existingBookingId !== null &&
      (!Number.isSafeInteger(existingBookingId) ||
        existingBookingId <= 0)
    ) {
      return jsonResponse(
        { error: "Invalid booking ID." },
        400,
      );
    }

    if (!validRedirect(successUrl)) {
      return jsonResponse(
        { error: "Invalid success redirect URL." },
        400,
      );
    }

    if (!validRedirect(cancelUrl)) {
      return jsonResponse(
        { error: "Invalid cancel redirect URL." },
        400,
      );
    }

    if (startDate < getPhilippineToday()) {
      return jsonResponse(
        { error: "The start date cannot be in the past." },
        400,
      );
    }

    // --------------------------------------------------
    // 6. CREATE ADMIN CLIENT
    // --------------------------------------------------

    admin = getAdminClient();

    // --------------------------------------------------
    // 7. VERIFY EXISTING BOOKING
    // --------------------------------------------------

    let existingBooking: any = null;
    let existingPayment: any = null;

    if (existingBookingId !== null) {
      const { data, error } = await admin
        .from("bookings")
        .select(
          "id, user_id, apartment_id, rental_type, duration, start_date, end_date, total_amount, status",
        )
        .eq("id", existingBookingId)
        .maybeSingle();

      if (error) {
        throw new Error(
          `Could not verify existing booking: ${error.message}`,
        );
      }

      if (!data) {
        return jsonResponse(
          { error: "Booking not found." },
          404,
        );
      }

      existingBooking = data;

      if (existingBooking.user_id !== user.id) {
        return jsonResponse(
          { error: "You are not authorized to pay for this booking." },
          403,
        );
      }

      if (existingBooking.status !== "pending") {
        return jsonResponse(
          { error: "Only pending bookings can be paid." },
          409,
        );
      }

      if (
        Number(existingBooking.apartment_id) !== apartmentId ||
        existingBooking.rental_type !== rentalType ||
        Number(existingBooking.duration) !== duration ||
        existingBooking.start_date !== startDate
      ) {
        return jsonResponse(
          { error: "The payment details do not match the original booking." },
          400,
        );
      }

      const { data: payment, error: paymentError } =
        await admin
          .from("payments")
          .select("id, payment_status")
          .eq("booking_id", existingBookingId)
          .maybeSingle();

      if (paymentError) {
        throw new Error(
          `Could not check existing payment: ${paymentError.message}`,
        );
      }

      existingPayment = payment;

      if (
        String(existingPayment?.payment_status || "").toLowerCase() ===
        "paid"
      ) {
        return jsonResponse(
          { error: "This booking has already been paid." },
          409,
        );
      }

      bookingId = existingBookingId;
      isExistingBooking = true;
    }

    // --------------------------------------------------
    // 8. GET APARTMENT DETAILS
    // --------------------------------------------------

    const { data: apartment, error: apartmentError } =
      await admin
        .from("apartments")
        .select("id, title, price, daily_rate, status")
        .eq("id", apartmentId)
        .maybeSingle();

    if (apartmentError) {
      throw new Error(
        `Could not retrieve apartment: ${apartmentError.message}`,
      );
    }

    if (!apartment) {
      return jsonResponse(
        { error: "Apartment not found." },
        404,
      );
    }

    if (
      apartment.status &&
      String(apartment.status).toLowerCase() !== "available"
    ) {
      return jsonResponse(
        { error: "This apartment is not currently available." },
        409,
      );
    }

    // --------------------------------------------------
    // 9. CALCULATE PAYMENT AMOUNT
    // --------------------------------------------------

    let totalAmount: number;

    if (isExistingBooking && existingBooking) {
      // Preserve the original reservation price.
      totalAmount = Number(existingBooking.total_amount);
    } else {
      const rate =
        rentalType === "Daily"
          ? Number(apartment.daily_rate ?? 0)
          : Number(apartment.price ?? 0);

      if (!Number.isFinite(rate) || rate <= 0) {
        return jsonResponse(
          { error: `The ${rentalType} rental rate must be greater than zero.` },
          400,
        );
      }

      totalAmount =
        Math.round(rate * duration * 100) / 100;
    }

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return jsonResponse(
        { error: "Invalid payment amount." },
        400,
      );
    }

    const amountInCentavos = Math.round(
      totalAmount * 100,
    );

    if (
      !Number.isSafeInteger(amountInCentavos) ||
      amountInCentavos <= 0
    ) {
      return jsonResponse(
        { error: "Invalid payment amount." },
        400,
      );
    }

    const endDate = isExistingBooking
      ? existingBooking.end_date
      : addRentalDuration(startDate, rentalType, duration);

    if (!isValidDate(endDate) || endDate <= startDate) {
      return jsonResponse(
        { error: "The calculated rental end date is invalid." },
        400,
      );
    }

    // --------------------------------------------------
    // 10. CHECK CONFIRMED BOOKINGS
    // --------------------------------------------------

    let confirmedQuery = admin
      .from("bookings")
      .select("id")
      .eq("apartment_id", apartmentId)
      .eq("status", "confirmed")
      .lt("start_date", endDate)
      .gt("end_date", startDate);

    if (bookingId !== null) {
      confirmedQuery = confirmedQuery.neq("id", bookingId);
    }

    const { data: confirmedBookings, error: confirmedError } =
      await confirmedQuery.limit(1);

    if (confirmedError) {
      throw new Error(
        `Could not check confirmed bookings: ${confirmedError.message}`,
      );
    }

    if (confirmedBookings?.length) {
      return jsonResponse(
        { error: "This apartment is already booked for those dates. Please choose another date." },
        409,
      );
    }

    // --------------------------------------------------
    // 11. CHECK OTHER PENDING RESERVATIONS
    // --------------------------------------------------

    const activeReservationFound =
      await expireOldPendingReservations(
        admin,
        apartmentId,
        startDate,
        endDate,
        bookingId,
      );

    if (activeReservationFound) {
      return jsonResponse(
        {
          error: "Another customer has an active or paid reservation for these dates. Please choose another date.",
          conflict: true,
        },
        409,
      );
    }

    // --------------------------------------------------
    // 12. CREATE OR REUSE BOOKING
    // --------------------------------------------------

    if (!isExistingBooking) {
      const { data: booking, error: bookingError } =
        await admin
          .from("bookings")
          .insert({
            user_id: user.id,
            apartment_id: apartmentId,
            rental_type: rentalType,
            duration,
            start_date: startDate,
            end_date: endDate,
            total_amount: totalAmount,
            status: "pending",
          })
          .select("id")
          .single();

      if (bookingError?.code === "23P01") {
        return jsonResponse(
          {
            success: false,
            conflict: true,
            error: "This apartment is no longer available for your selected dates. Please choose another date.",
          },
          409,
        );
      }

      if (bookingError || !booking) {
        throw new Error(
          `Could not create booking: ${bookingError?.message ?? "No booking record returned."}`,
        );
      }

      bookingId = Number(booking.id);

      if (
        !Number.isSafeInteger(bookingId) ||
        bookingId <= 0
      ) {
        throw new Error(
          "Invalid booking ID returned by Supabase.",
        );
      }

      console.log("Created new booking:", bookingId);
    } else {
      console.log("Reusing existing booking:", bookingId);
    }

    // --------------------------------------------------
    // 13. BUILD PAYMONGO RETURN URLS
    // --------------------------------------------------

    const finalSuccessUrl = addBookingIdToUrl(
      successUrl,
      bookingId!,
      "success",
    );

    const finalCancelUrl = addBookingIdToUrl(
      cancelUrl,
      bookingId!,
      "cancelled",
    );

    // --------------------------------------------------
    // 14. CREATE PAYMONGO CHECKOUT SESSION
    // --------------------------------------------------

    const referenceNumber = `BOOKING-${bookingId}`;

    const paymongoResponse = await fetch(
      "https://api.paymongo.com/v2/checkout_sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${paymongoSecret}:`)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          data: {
            attributes: {
              line_items: [
                {
                  name: `Apartment Rental - ${apartment.title}`,
                  amount: amountInCentavos,
                  currency: "PHP",
                  quantity: 1,
                },
              ],
              payment_method_types: [
                "card",
                "gcash",
                "qrph",
              ],
              success_url: finalSuccessUrl,
              cancel_url: finalCancelUrl,
              reference_number: referenceNumber,
              send_email_receipt: true,
              metadata: {
                booking_id: String(bookingId),
                user_id: user.id,
              },
            },
          },
        }),
      },
    );

    let paymongoData: any;

    try {
      paymongoData = await paymongoResponse.json();
    } catch {
      throw new Error(
        "PayMongo returned an unreadable response.",
      );
    }

    if (!paymongoResponse.ok) {
      console.error(
        "PAYMONGO ERROR:",
        JSON.stringify(paymongoData),
      );

      // Only change the booking status for a newly created booking.
      if (!isExistingBooking) {
        await updateBookingStatus(
          admin,
          bookingId!,
          "payment_failed",
        );
      }

      const paymongoMessage =
        paymongoData?.errors?.[0]?.detail ??
        paymongoData?.errors?.[0]?.code ??
        paymongoData?.error?.message ??
        "Unknown PayMongo API error.";

      return jsonResponse(
        {
          error: `PayMongo rejected the checkout request: ${paymongoMessage}`,
          paymongo_status: paymongoResponse.status,
          booking_id: bookingId,
        },
        502,
      );
    }

    // --------------------------------------------------
    // 15. GET CHECKOUT SESSION DETAILS
    // --------------------------------------------------

    const checkoutSessionId = paymongoData?.data?.id;

    const checkoutUrl =
      paymongoData?.data?.attributes?.checkout_url;

    if (
      typeof checkoutSessionId !== "string" ||
      typeof checkoutUrl !== "string" ||
      !checkoutUrl.startsWith(
        "https://checkout.paymongo.com/",
      )
    ) {
      if (!isExistingBooking) {
        await updateBookingStatus(
          admin,
          bookingId!,
          "payment_setup_failed",
        );
      }

      throw new Error(
        "PayMongo did not return a valid checkout session or checkout URL.",
      );
    }

    // --------------------------------------------------
    // 16. SAVE OR UPDATE PAYMENT RECORD
    // --------------------------------------------------

    let paymentError: any = null;

    if (existingPayment?.id) {
      const { error } = await admin
        .from("payments")
        .update({
          amount: totalAmount,
          currency: "PHP",
          payment_status: "pending",
          paymongo_checkout_session_id: checkoutSessionId,
          checkout_url: checkoutUrl,
        })
        .eq("id", existingPayment.id)
        .eq("booking_id", bookingId);

      paymentError = error;
    } else {
      const { error } = await admin
        .from("payments")
        .insert({
          booking_id: bookingId,
          user_id: user.id,
          amount: totalAmount,
          currency: "PHP",
          payment_status: "pending",
          paymongo_checkout_session_id: checkoutSessionId,
          checkout_url: checkoutUrl,
        });

      paymentError = error;
    }

    if (paymentError) {
      console.error(
        "Payment database save error:",
        paymentError.message,
      );

      if (!isExistingBooking) {
        await updateBookingStatus(
          admin,
          bookingId!,
          "payment_setup_failed",
        );
      }

      throw new Error(
        `Could not save payment record: ${paymentError.message}`,
      );
    }

    paymentSaved = true;

    // --------------------------------------------------
    // 17. RETURN CHECKOUT DETAILS
    // --------------------------------------------------

    console.log("--------------------------------");
    console.log("PAYMONGO CHECKOUT CREATED");
    console.log("Booking ID:", bookingId);
    console.log("Existing Booking:", isExistingBooking);
    console.log("Checkout Session:", checkoutSessionId);
    console.log("Amount:", totalAmount);
    console.log("--------------------------------");

    return jsonResponse({
      success: true,
      booking_id: bookingId,
      checkout_session_id: checkoutSessionId,
      checkout_url: checkoutUrl,
      success_url: finalSuccessUrl,
      cancel_url: finalCancelUrl,
      total_amount: totalAmount,
      currency: "PHP",
    });
  } catch (error) {
    const message = getErrorMessage(error);

    console.error(
      "CREATE PAYMONGO CHECKOUT ERROR:",
      message,
    );

    // Do not change an existing booking's status just because
    // a new checkout attempt failed.
    if (
      admin &&
      bookingId !== null &&
      !paymentSaved &&
      !isExistingBooking
    ) {
      await updateBookingStatus(
        admin,
        bookingId,
        "payment_setup_failed",
      );
    }

    return jsonResponse(
      {
        success: false,
        error: message,
        booking_id: bookingId,
      },
      500,
    );
  }
});
