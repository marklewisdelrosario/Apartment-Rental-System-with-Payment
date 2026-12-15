
import React, { useCallback, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  StatusBar,
} from "react-native";

import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";

import { supabase } from "../services/supabase";

// Dashboard sections and database tables.
const dashboardItems = [
  {
    title: "Total Tenants",
    table: "profiles",
    icon: "users",
    color: "#2563EB",
    background: "#EAF1FF",
  },
  {
    title: "Apartments",
    table: "apartments",
    icon: "home",
    color: "#0D9488",
    background: "#E6F7F4",
  },
  {
    title: "Bookings",
    table: "bookings",
    icon: "calendar",
    color: "#D97706",
    background: "#FFF4E5",
  },
  {
    title: "Payments",
    table: "payments",
    icon: "credit-card",
    color: "#7C3AED",
    background: "#F1EAFF",
  },
  {
    title: "NFC Cards",
    table: "access_cards",
    icon: "smartphone",
    color: "#DB2777",
    background: "#FCEAF3",
  },
];

export default function AdminDashboardScreen({ navigation }) {
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Retrieves record counts from Supabase.
  const fetchDashboardData = async () => {
    try {
      setErrorMessage("");

      const results = await Promise.all(
        dashboardItems.map(async (item) => {
          const { count, error } = await supabase
            .from(item.table)
            .select("*", { count: "exact", head: true });

          if (error) throw error;

          return {
            table: item.table,
            count: count ?? 0,
          };
        })
      );

      const updatedCounts = {};

      results.forEach((item) => {
        updatedCounts[item.table] = item.count;
      });

      setCounts(updatedCounts);
    } catch (error) {
      console.error("ADMIN DASHBOARD ERROR:", error);
      setErrorMessage(
        error.message || "Unable to load dashboard data."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Refresh dashboard whenever it becomes active.
  useFocusEffect(
    useCallback(() => {
      fetchDashboardData();
    }, [])
  );

  // Pull-to-refresh function.
  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  // Opens the selected database section.
  const openSection = (table) => {
    navigation.navigate("AdminDetails", {
      section: table,
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#F5F7FB"
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#2563EB"
          />
        }
      >
        {/* TOP HEADER */}
        <View style={styles.topHeader}>
          <View>
            <Text style={styles.brandName}>
              SMART APARTMENT
            </Text>
            <Text style={styles.brandSubtitle}>
              MANAGEMENT SYSTEM
            </Text>
          </View>

          <View style={styles.adminIcon}>
            <Feather
              name="shield"
              size={23}
              color="#2563EB"
            />
          </View>
        </View>

        {/* WELCOME BANNER */}
        <View style={styles.welcomeCard}>
          <View style={styles.welcomeContent}>
            <View style={styles.adminBadge}>
              <Feather
                name="shield"
                size={13}
                color="#FFFFFF"
              />
              <Text style={styles.adminBadgeText}>
                ADMINISTRATOR
              </Text>
            </View>

            <Text style={styles.welcomeTitle}>
              Welcome Back!
            </Text>

            <Text style={styles.welcomeDescription}>
              Manage your apartment rental system and
              monitor your database records.
            </Text>
          </View>

          <View style={styles.welcomeDecoration}>
            <Feather
              name="layout-dashboard"
              size={76}
              color="rgba(255,255,255,0.13)"
            />
          </View>
        </View>

        {/* DATABASE OVERVIEW HEADER */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Database Overview
            </Text>

            <Text style={styles.sectionSubtitle}>
              Your system at a glance
            </Text>
          </View>

          <View style={styles.liveIndicator}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>
              LIVE DATA
            </Text>
          </View>
        </View>

        {/* LOADING */}
        {loading ? (
          <ActivityIndicator
            size="large"
            color="#2563EB"
            style={styles.loader}
          />
        ) : (
          <>
            {/* ERROR MESSAGE */}
            {errorMessage ? (
              <View style={styles.errorBox}>
                <Feather
                  name="alert-circle"
                  size={20}
                  color="#DC2626"
                />

                <Text style={styles.errorText}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* DATABASE CARDS */}
            <View style={styles.grid}>
              {dashboardItems.map((item) => (
                <TouchableOpacity
                  key={item.table}
                  style={styles.statCard}
                  activeOpacity={0.75}
                  onPress={() => openSection(item.table)}
                >
                  <View style={styles.cardTop}>
                    <View
                      style={[
                        styles.iconContainer,
                        { backgroundColor: item.background },
                      ]}
                    >
                      <Feather
                        name={item.icon}
                        size={21}
                        color={item.color}
                      />
                    </View>

                    <Feather
                      name="arrow-up-right"
                      size={19}
                      color="#A0AABC"
                    />
                  </View>

                  <Text style={styles.statCount}>
                    {counts[item.table] ?? "—"}
                  </Text>

                  <Text style={styles.statTitle}>
                    {item.title}
                  </Text>

                  <Text style={styles.cardHint}>
                    View records
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* FOOTER */}
        <View style={styles.footer}>
          <Feather
            name="refresh-cw"
            size={13}
            color="#94A3B8"
          />

          <Text style={styles.footerText}>
            Pull down to refresh database information.
          </Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

// STYLES
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FB",
  },

  scrollContent: {
    padding: 20,
    paddingBottom: 35,
  },

  // Top Header
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },

  brandName: {
    fontSize: 17,
    fontWeight: "900",
    color: "#152238",
    letterSpacing: 1.2,
  },

  brandSubtitle: {
    fontSize: 9,
    fontWeight: "700",
    color: "#8995A6",
    letterSpacing: 2,
    marginTop: 4,
  },

  adminIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: "#EAF1FF",
    justifyContent: "center",
    alignItems: "center",
  },

  // Welcome Banner
  welcomeCard: {
    backgroundColor: "#172B4D",
    borderRadius: 22,
    padding: 23,
    marginBottom: 30,
    overflow: "hidden",
    minHeight: 190,
    justifyContent: "center",
  },

  welcomeContent: {
    zIndex: 1,
  },

  adminBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    marginBottom: 17,
  },

  adminBadgeText: {
    fontSize: 10,
    color: "#FFFFFF",
    fontWeight: "800",
    letterSpacing: 1,
  },

  welcomeTitle: {
    fontSize: 27,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  welcomeDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: "#D5DFEF",
    marginTop: 9,
    maxWidth: "85%",
  },

  welcomeDecoration: {
    position: "absolute",
    right: -10,
    bottom: -15,
    transform: [{ rotate: "-12deg" }],
  },

  // Section Header
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 17,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#152238",
  },

  sectionSubtitle: {
    fontSize: 12,
    color: "#8995A6",
    marginTop: 5,
  },

  liveIndicator: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E7F8EF",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 6,
  },

  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 10,
    backgroundColor: "#16A34A",
  },

  liveText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#15803D",
    letterSpacing: 0.5,
  },

  // Database Cards
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 13,
  },

  statCard: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: "#FFFFFF",
    padding: 17,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E9EDF4",
    minHeight: 155,
  },

  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 17,
  },

  iconContainer: {
    width: 43,
    height: 43,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },

  statCount: {
    fontSize: 29,
    fontWeight: "900",
    color: "#152238",
  },

  statTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#526176",
    marginTop: 4,
  },

  cardHint: {
    fontSize: 10,
    color: "#9AA5B5",
    marginTop: 9,
  },

  // Loading and Errors
  loader: {
    marginVertical: 45,
  },

  errorBox: {
    backgroundColor: "#FEE2E2",
    padding: 14,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 15,
  },

  errorText: {
    color: "#991B1B",
    fontSize: 12,
    flex: 1,
  },

  // Footer
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    marginTop: 28,
  },

  footerText: {
    fontSize: 11,
    color: "#94A3B8",
  },
});
