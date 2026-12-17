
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
  Alert,
} from "react-native";

import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";

import { supabase } from "../services/supabase";

const dashboardItems = [
  {
    title: "Total Tenants",
    subtitle: "Registered users",
    table: "profiles",
    icon: "users",
    color: "#2563EB",
    background: "#EAF1FF",
  },
  {
    title: "Apartments",
    subtitle: "Property listings",
    table: "apartments",
    icon: "home",
    color: "#0D9488",
    background: "#E6F7F4",
  },
  {
    title: "Bookings",
    subtitle: "Rental reservations",
    table: "bookings",
    icon: "calendar",
    color: "#D97706",
    background: "#FFF4E5",
  },
  {
    title: "Payments",
    subtitle: "Payment records",
    table: "payments",
    icon: "credit-card",
    color: "#7C3AED",
    background: "#F1EAFF",
  },
  {
    title: "NFC Cards",
    subtitle: "Access card records",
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

  const fetchDashboardData = async () => {
    try {
      setErrorMessage("");

      const results = await Promise.all(
        dashboardItems.map(async (item) => {
          let query = supabase
            .from(item.table)
            .select("*", { count: "exact", head: true });

          // Count tenants only, excluding administrators.
          if (item.table === "profiles") {
            query = query.eq("role", "tenant");
          }

          const { count, error } = await query;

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
        error.message || "Unable to load database information."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchDashboardData();
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  const openSection = (table) => {
    navigation.navigate("AdminDetails", {
      section: table,
    });
  };

  const handleSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error("SIGN OUT ERROR:", error);
        Alert.alert("Sign Out Failed", error.message);
        return;
      }

      navigation.reset({
        index: 0,
        routes: [{ name: "Login" }],
      });

    } catch (error) {
      console.error("SIGN OUT ERROR:", error);

      Alert.alert(
        "Error",
        error.message || "Unable to sign out."
      );
    }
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
        {/* HEADER */}
        <View style={styles.topHeader}>
          <View>
            <Text style={styles.brandName}>
              SMART APARTMENT
            </Text>
            <Text style={styles.brandSubtitle}>
              MANAGEMENT SYSTEM
            </Text>
          </View>

          {/* SIGN OUT BUTTON */}
          <TouchableOpacity
            style={styles.signOutButton}
            onPress={handleSignOut}
            activeOpacity={0.75}
          >
            <Feather
              name="log-out"
              size={17}
              color="#DC2626"
            />
            <Text style={styles.signOutText}>
              Sign Out
            </Text>
          </TouchableOpacity>
        </View>

        {/* WELCOME BANNER */}
        <View style={styles.welcomeCard}>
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
            Manage your apartment rental system,
            monitor activities, and review database records.
          </Text>

          <View style={styles.welcomeDecoration}>
            <Feather
              name="grid"
              size={85}
              color="rgba(255,255,255,0.12)"
            />
          </View>
        </View>

        {/* DATABASE OVERVIEW */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Dashboard Overview
            </Text>
            <Text style={styles.sectionSubtitle}>
              Summary of your system records
            </Text>
          </View>

          <View
            style={[
              styles.connectionBadge,
              errorMessage
                ? styles.connectionError
                : styles.connectionSuccess,
            ]}
          >
            <View
              style={[
                styles.connectionDot,
                errorMessage
                  ? styles.errorDot
                  : styles.successDot,
              ]}
            />

            <Text
              style={[
                styles.connectionText,
                errorMessage
                  ? styles.errorConnectionText
                  : styles.successConnectionText,
              ]}
            >
              {errorMessage ? "CHECK DATA" : "DATABASE"}
            </Text>
          </View>
        </View>

        {/* LOADING */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color="#2563EB"
            />
            <Text style={styles.loadingText}>
              Loading dashboard information...
            </Text>
          </View>
        ) : (
          <>
            {/* ERROR */}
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

            {/* STATISTICS */}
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

                  <Text style={styles.cardSubtitle}>
                    {item.subtitle}
                  </Text>

                  <View style={styles.viewRecords}>
                    <Text style={styles.viewRecordsText}>
                      View records
                    </Text>
                    <Feather
                      name="chevron-right"
                      size={13}
                      color="#2563EB"
                    />
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* REFRESH FOOTER */}
        <TouchableOpacity
          style={styles.refreshButton}
          onPress={onRefresh}
          disabled={refreshing}
        >
          <Feather
            name="refresh-cw"
            size={14}
            color="#64748B"
          />
          <Text style={styles.refreshText}>
            {refreshing
              ? "Refreshing database..."
              : "Refresh dashboard"}
          </Text>
        </TouchableOpacity>

        <Text style={styles.footer}>
          SMART APARTMENT RENTAL SYSTEM
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FB",
  },

  scrollContent: {
    padding: 20,
    paddingBottom: 35,
  },

  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 25,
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

  // SIGN OUT STYLES
  signOutButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
  },

  signOutText: {
    color: "#DC2626",
    fontSize: 12,
    fontWeight: "800",
  },

  adminIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: "#EAF1FF",
    justifyContent: "center",
    alignItems: "center",
  },

  welcomeCard: {
    backgroundColor: "#172B4D",
    borderRadius: 22,
    padding: 23,
    marginBottom: 30,
    minHeight: 190,
    justifyContent: "center",
    overflow: "hidden",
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
    maxWidth: "88%",
  },

  welcomeDecoration: {
    position: "absolute",
    right: -10,
    bottom: -15,
    transform: [{ rotate: "-12deg" }],
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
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

  connectionBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 6,
  },

  connectionSuccess: {
    backgroundColor: "#E7F8EF",
  },

  connectionError: {
    backgroundColor: "#FEE2E2",
  },

  connectionDot: {
    width: 7,
    height: 7,
    borderRadius: 10,
  },

  successDot: {
    backgroundColor: "#16A34A",
  },

  errorDot: {
    backgroundColor: "#DC2626",
  },

  connectionText: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  successConnectionText: {
    color: "#15803D",
  },

  errorConnectionText: {
    color: "#991B1B",
  },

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
    minHeight: 185,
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
    fontWeight: "800",
    color: "#526176",
    marginTop: 4,
  },

  cardSubtitle: {
    fontSize: 10,
    color: "#9AA5B5",
    marginTop: 4,
  },

  viewRecords: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 3,
  },

  viewRecordsText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#2563EB",
  },

  loadingContainer: {
    alignItems: "center",
    paddingVertical: 50,
  },

  loadingText: {
    fontSize: 12,
    color: "#8995A6",
    marginTop: 12,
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

  refreshButton: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E9EDF4",
    borderRadius: 13,
    paddingVertical: 13,
    marginTop: 25,
  },

  refreshText: {
    color: "#526176",
    fontSize: 11,
    fontWeight: "700",
  },

  footer: {
    textAlign: "center",
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1,
    color: "#A0AABC",
    marginTop: 22,
  },
});
