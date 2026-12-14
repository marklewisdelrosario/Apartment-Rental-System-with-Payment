import React, { useEffect, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from "react-native";

import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../services/supabase";

// =====================================================
// COLORS
// =====================================================

const BLUE = "#2563EB";
const GREEN = "#15803D";
const TEXT = "#111827";
const MUTED = "#64748B";
const BG = "#F8FAFC";

// =====================================================
// CLAIM ACCESS CARD SCREEN
// =====================================================

export default function ClaimAccessCardScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [hasCard, setHasCard] = useState(false);
  const [error, setError] = useState("");

  // ===================================================
  // CHECK TENANT ACCESS CARD
  // Automatically checks if the logged-in tenant
  // already has an assigned NFC card.
  // ===================================================

  useEffect(() => {
    const checkAccessCard = async () => {
      try {
        setLoading(true);
        setError("");

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          throw new Error("Please log in to view your access card.");
        }

        const { data, error: cardError } = await supabase
          .from("access_cards")
          .select("claim_status")
          .eq("user_id", user.id)
          .maybeSingle();

        if (cardError) throw cardError;

        setHasCard(data?.claim_status === "claimed");

      } catch (err) {
        console.error("ACCESS CARD ERROR:", err);
        setError(err.message || "Unable to check your access card.");
      } finally {
        setLoading(false);
      }
    };

    checkAccessCard();
  }, []);

  // ===================================================
  // SCREEN UI
  // ===================================================

  return (
    <SafeAreaView style={styles.screen}>

      {/* HEADER */}
      <View style={styles.header}>
        <Feather
          name="credit-card"
          size={22}
          color={BLUE}
        />

        <Text style={styles.headerTitle}>
          Access Card
        </Text>
      </View>

      {/* MAIN CONTENT */}
      <View style={styles.content}>

        {loading ? (
          <ActivityIndicator
            size="large"
            color={BLUE}
          />
        ) : error ? (

          // ERROR STATE
          <>
            <Feather
              name="alert-circle"
              size={65}
              color="#DC2626"
            />

            <Text style={styles.title}>
              Unable to Check Card
            </Text>

            <Text style={styles.description}>
              {error}
            </Text>
          </>

        ) : hasCard ? (

          // CARD ALREADY CLAIMED
          <>
            <View style={styles.successIcon}>
              <Feather
                name="check-circle"
                size={55}
                color={GREEN}
              />
            </View>

            <Text style={styles.title}>
              Card Already Claimed
            </Text>

            <Text style={styles.description}>
              Your NFC access card has already been assigned
              to your account. You can use the same card for
              your eligible future bookings.
            </Text>
          </>

        ) : (

          // NO CARD ASSIGNED YET
          <>
            <View style={styles.iconContainer}>
              <Feather
                name="credit-card"
                size={55}
                color={BLUE}
              />
            </View>

            <Text style={styles.title}>
              Get Your Access Card
            </Text>

            <Text style={styles.description}>
              You don't have an assigned NFC access card yet.
              Please get your assigned card from the property
              staff to activate your apartment access.
            </Text>
          </>

        )}

      </View>
    </SafeAreaView>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({

  // Main screen
  screen: {
    flex: 1,
    backgroundColor: BG,
  },

  // Header
  header: {
    height: 60,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: TEXT,
  },

  // Main content
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },

  // Unassigned card icon
  iconContainer: {
    width: 110,
    height: 110,
    borderRadius: 60,
    backgroundColor: "#DBEAFE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 25,
  },

  // Assigned card icon
  successIcon: {
    width: 110,
    height: 110,
    borderRadius: 60,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 25,
  },

  // Title
  title: {
    fontSize: 24,
    fontWeight: "900",
    color: TEXT,
    textAlign: "center",
  },

  // Description
  description: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 23,
    textAlign: "center",
    marginTop: 13,
  },

});
