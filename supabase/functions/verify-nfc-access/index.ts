import { createClient } from "npm:@supabase/supabase-js@2";

// =====================================================
// CONFIGURATION
// =====================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-device-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const DEVICE_API_KEY = Deno.env.get("DEVICE_API_KEY");

// =====================================================
// GET CURRENT PHILIPPINE DATE
// =====================================================

function getPhilippineDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

// =====================================================
// NFC ACCESS VERIFICATION
// =====================================================

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json(
      { success: false, message: "Method not allowed" },
      { status: 405, headers: corsHeaders }
    );
  }

  try {
    // 1. Authenticate ESP32
    const deviceKey = req.headers.get("x-device-key");

    if (!DEVICE_API_KEY || deviceKey !== DEVICE_API_KEY) {
      return Response.json(
        { success: false, message: "Unauthorized device" },
        { status: 401, headers: corsHeaders }
      );
    }

    // 2. Validate NFC card UID
    const body = await req.json();
    const cardUid = body.card_uid;

    if (
      typeof cardUid !== "string" ||
      !/^[0-9A-Fa-f]{8,20}$/.test(cardUid)
    ) {
      return Response.json(
        { success: false, message: "Invalid card UID" },
        { status: 400, headers: corsHeaders }
      );
    }

    // 3. Find the assigned NFC card
    const { data: card, error: cardError } = await supabase
      .from("access_cards")
      .select("user_id, is_active, claim_status")
      .eq("card_uid", cardUid.toUpperCase())
      .maybeSingle();

    if (cardError) throw cardError;

    // 4. Check card registration and status
    if (
      !card ||
      !card.user_id ||
      !card.is_active ||
      card.claim_status !== "claimed"
    ) {
      return Response.json(
        {
          success: true,
          authorized: false,
          message: "Card is not claimed, registered, or active",
        },
        { headers: corsHeaders }
      );
    }

    // 5. Get today's Philippine date
    const today = getPhilippineDate();

    // 6. Find the tenant's valid confirmed bookings
    const { data: bookings, error: bookingError } = await supabase
      .from("bookings")
      .select("id")
      .eq("user_id", card.user_id)
      .eq("status", "confirmed")
      .lte("start_date", today)
      .gte("end_date", today);

    if (bookingError) throw bookingError;

    if (!bookings || bookings.length === 0) {
      return Response.json(
        {
          success: true,
          authorized: false,
          message: "No valid booking for today",
        },
        { headers: corsHeaders }
      );
    }

    // 7. Check for a paid booking
    const bookingIds = bookings.map((booking) => booking.id);

    const { data: payments, error: paymentError } = await supabase
      .from("payments")
      .select("id")
      .eq("user_id", card.user_id)
      .eq("payment_status", "paid")
      .in("booking_id", bookingIds)
      .limit(1);

    if (paymentError) throw paymentError;

    if (!payments || payments.length === 0) {
      return Response.json(
        {
          success: true,
          authorized: false,
          message: "Booking payment is not completed",
        },
        { headers: corsHeaders }
      );
    }

    // 8. Grant access
    return Response.json(
      {
        success: true,
        authorized: true,
        message: "Access granted",
      },
      { headers: corsHeaders }
    );

  } catch (error) {
    console.error("NFC verification error:", error);

    return Response.json(
      {
        success: false,
        authorized: false,
        message: "Verification failed",
      },
      { status: 500, headers: corsHeaders }
    );
  }
});
