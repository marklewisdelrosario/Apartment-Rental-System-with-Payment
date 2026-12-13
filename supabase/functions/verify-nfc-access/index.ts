import { createClient } from "npm:@supabase/supabase-js@2";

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
    // Authenticate the ESP32 device
    const deviceKey = req.headers.get("x-device-key");

    if (!DEVICE_API_KEY || deviceKey !== DEVICE_API_KEY) {
      return Response.json(
        { success: false, message: "Unauthorized device" },
        { status: 401, headers: corsHeaders }
      );
    }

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

    // Find registered NFC card
    const { data: card, error: cardError } = await supabase
      .from("access_cards")
      .select("booking_id, is_active")
      .eq("card_uid", cardUid.toUpperCase())
      .maybeSingle();

    if (cardError) throw cardError;

    if (!card || !card.is_active) {
      return Response.json(
        { success: true, authorized: false, message: "Card not registered or inactive" },
        { headers: corsHeaders }
      );
    }

    // Find associated booking
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("status, start_date, end_date")
      .eq("id", card.booking_id)
      .maybeSingle();

    if (bookingError) throw bookingError;

    if (!booking) {
      return Response.json(
        { success: true, authorized: false, message: "Booking not found" },
        { headers: corsHeaders }
      );
    }

    // Check booking status and dates
    const today = getPhilippineDate();

    const validBooking =
      booking.status === "confirmed" &&
      booking.start_date <= today &&
      booking.end_date >= today;

    if (!validBooking) {
      return Response.json(
        { success: true, authorized: false, message: "Booking is not currently valid" },
        { headers: corsHeaders }
      );
    }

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
      { success: false, message: "Verification failed" },
      { status: 500, headers: corsHeaders }
    );
  }
});
