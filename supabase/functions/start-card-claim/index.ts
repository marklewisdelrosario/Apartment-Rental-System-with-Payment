import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (data: object, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") {
    return respond({ success: false, message: "Method not allowed." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return respond({ success: false, message: "Please log in first." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const admin = createClient(supabaseUrl, serviceKey);

    const token = authHeader.replace(/^Bearer\s+/i, "");

    const {
      data: { user },
      error: authError,
    } = await admin.auth.getUser(token);

    if (authError || !user) {
      return respond({ success: false, message: "Invalid session." }, 401);
    }

    const { booking_id } = await req.json();

    if (!booking_id) {
      return respond({ success: false, message: "Booking ID is required." }, 400);
    }

    const { data: booking, error: bookingError } = await admin
      .from("bookings")
      .select("id, user_id, status")
      .eq("id", booking_id)
      .eq("user_id", user.id)
      .eq("status", "confirmed")
      .maybeSingle();

    if (bookingError || !booking) {
      return respond({
        success: false,
        message: "No confirmed booking was found.",
      }, 403);
    }

    const { data: payment, error: paymentError } = await admin
      .from("payments")
      .select("payment_status")
      .eq("booking_id", booking.id)
      .eq("user_id", user.id)
      .eq("payment_status", "paid")
      .limit(1)
      .maybeSingle();

    if (paymentError || !payment) {
      return respond({
        success: false,
        message: "Your booking must be paid before claiming a card.",
      }, 403);
    }

    const { data: existingCard, error: cardError } = await admin
      .from("access_cards")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (cardError) {
      throw cardError;
    }

    if (existingCard) {
      return respond({
        success: true,
        already_claimed: true,
        message: "You already have an assigned access card.",
      });
    }

    const { data: pending, error: pendingError } = await admin
      .from("card_claim_sessions")
      .select("id")
      .eq("user_id", user.id)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .limit(1)
      .maybeSingle();

    if (pendingError) {
      throw pendingError;
    }

    if (pending) {
      const { error: deleteError } = await admin
        .from("card_claim_sessions")
          .delete()
          .eq("id", pending.id)
          .eq("user_id", user.id);

      if (deleteError) {
        throw deleteError;
      }
    }

    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    const claimToken = Array.from(randomBytes)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const tokenHash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(claimToken),
    );

    const tokenHashHex = Array.from(new Uint8Array(tokenHash))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const { data: session, error: insertError } = await admin
      .from("card_claim_sessions")
      .insert({
        user_id: user.id,
        booking_id: booking.id,
        token_hash: tokenHashHex,
        expires_at: expiresAt,
      })
      .select("id")
      .single();

    if (insertError) {
      throw insertError;
    }

    return respond({
      success: true,
      claim_id: session.id,
      claim_token: claimToken,
      expires_at: expiresAt,
      message: "Card claim session started. Scan your assigned card.",
    });
  } catch (error) {
    console.error("start-card-claim error:", error);

    return respond({
      success: false,
      message: "Unable to start card claim. Please try again.",
    }, 500);
  }
});
