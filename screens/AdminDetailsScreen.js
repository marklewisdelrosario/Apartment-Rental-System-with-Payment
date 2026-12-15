import React, { useCallback, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from "react-native";

import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { supabase } from "../services/supabase";

const sections = {
  profiles: {
    title: "Total Tenants",
    icon: "users",
  },
  apartments: {
    title: "Apartments",
    icon: "home",
  },
  bookings: {
    title: "Bookings",
    icon: "calendar",
  },
  payments: {
    title: "Payments",
    icon: "credit-card",
  },
  access_cards: {
    title: "NFC Cards",
    icon: "smartphone",
  },
};

export default function AdminDetailsScreen({ route, navigation }) {
  const section = route.params?.section;
  const config = sections[section];

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const fetchRecords = async () => {
    try {
      setErrorMessage("");

      if (!config) {
        throw new Error("Invalid dashboard section.");
      }

      let query = supabase
        .from(section)
        .select("*")
        .limit(100);

      if (section === "profiles") {
        query = query.eq("role", "tenant");
      }

      const { data, error } = await query;

      if (error) throw error;

      setRecords(data || []);
    } catch (error) {
      console.error("ADMIN DETAILS ERROR:", error);
      setErrorMessage(error.message || "Unable to load records.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchRecords();
    }, [section])
  );

  const formatValue = (value) => {
    if (value === null || value === undefined || value === "") {
      return "—";
    }

    if (typeof value === "object") {
      return JSON.stringify(value);
    }

    return String(value);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Feather name="arrow-left" size={22} color="#172B4D" />
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.title}>
            {config?.title || "Admin Details"}
          </Text>
          <Text style={styles.subtitle}>
            Database Records
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Feather
            name={config?.icon || "database"}
            size={21}
            color="#2563EB"
          />
        </View>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>TOTAL RECORDS</Text>
        <Text style={styles.summaryCount}>{records.length}</Text>
        <Text style={styles.summaryNote}>
          Showing up to 100 records
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#2563EB"
          style={styles.loader}
        />
      ) : errorMessage ? (
        <View style={styles.messageContainer}>
          <Feather name="alert-circle" size={30} color="#DC2626" />
          <Text style={styles.errorText}>{errorMessage}</Text>
          <TouchableOpacity onPress={fetchRecords}>
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : records.length === 0 ? (
        <View style={styles.messageContainer}>
          <Feather name="inbox" size={35} color="#94A3B8" />
          <Text style={styles.emptyTitle}>No Records Found</Text>
          <Text style={styles.emptyText}>
            There are currently no records in this section.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.recordsContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchRecords();
              }}
            />
          }
        >
          {records.map((record, index) => (
            <View
              key={String(record.id ?? record.user_id ?? index)}
              style={styles.recordCard}
            >
              <Text style={styles.recordNumber}>
                RECORD #{index + 1}
              </Text>

              {Object.entries(record).map(([key, value]) => (
                <View key={key} style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>
                    {key.replace(/_/g, " ").toUpperCase()}
                  </Text>
                  <Text style={styles.fieldValue}>
                    {formatValue(value)}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FB",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 20,
    gap: 13,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    color: "#152238",
  },
  subtitle: {
    fontSize: 12,
    color: "#8995A6",
    marginTop: 4,
  },
  headerIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: "#EAF1FF",
    justifyContent: "center",
    alignItems: "center",
  },
  summary: {
    backgroundColor: "#172B4D",
    marginHorizontal: 20,
    marginBottom: 18,
    padding: 20,
    borderRadius: 18,
  },
  summaryLabel: {
    color: "#B9C9DF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  summaryCount: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "900",
    marginTop: 5,
  },
  summaryNote: {
    color: "#D5DFEF",
    fontSize: 11,
    marginTop: 3,
  },
  loader: {
    marginTop: 50,
  },
  recordsContainer: {
    paddingHorizontal: 20,
    paddingBottom: 30,
  },
  recordCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: "#E9EDF4",
  },
  recordNumber: {
    color: "#2563EB",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 13,
  },
  fieldRow: {
    borderTopWidth: 1,
    borderTopColor: "#F0F2F6",
    paddingVertical: 9,
  },
  fieldLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: "#8995A6",
    marginBottom: 4,
  },
  fieldValue: {
    fontSize: 12,
    color: "#26364D",
  },
  messageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  errorText: {
    color: "#DC2626",
    textAlign: "center",
    marginTop: 12,
  },
  retryText: {
    color: "#2563EB",
    fontWeight: "800",
    marginTop: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#152238",
    marginTop: 12,
  },
  emptyText: {
    color: "#8995A6",
    textAlign: "center",
    fontSize: 12,
    marginTop: 6,
  },
});
