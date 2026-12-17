
import React, { useCallback, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
} from "react-native";

import { Feather } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { supabase } from "../services/supabase";

const sections = {
  profiles: {
    title: "Total Tenants",
    subtitle: "Registered tenant accounts",
    icon: "users",
  },
  apartments: {
    title: "Apartments",
    subtitle: "Property listings",
    icon: "home",
  },
  bookings: {
    title: "Bookings",
    subtitle: "Rental reservations",
    icon: "calendar",
  },
  payments: {
    title: "Payments",
    subtitle: "Payment transactions",
    icon: "credit-card",
  },
  access_cards: {
    title: "NFC Cards",
    subtitle: "Tenant access cards",
    icon: "smartphone",
  },
};

const fieldLabels = {
  full_name: "Tenant Name",
  email: "Email Address",
  phone: "Phone Number",
  created_at: "Registered",
  title: "Apartment",
  description: "Description",
  location: "Location",
  price: "Price",
  bedrooms: "Bedrooms",
  bathrooms: "Bathrooms",
  daily_rate: "Daily Rate",
  image_url: "Image URL",
  status: "Status",
  user_id: "Tenant ID",
  apartment_id: "Apartment ID",
  booking_id: "Booking ID",
  rental_type: "Rental Type",
  duration: "Duration",
  start_date: "Start Date",
  end_date: "End Date",
  total_amount: "Total Amount",
  amount: "Amount",
  currency: "Currency",
  payment_method: "Payment Method",
  payment_status: "Payment Status",
  card_uid: "Card UID",
  claim_status: "Claim Status",
  is_active: "Card Active",
};

const displayFields = {
  profiles: [
    "full_name",
    "email",
    "phone",
    "created_at",
  ],
  apartments: [
    "title",
    "description",
    "location",
    "price",
    "daily_rate",
    "bedrooms",
    "bathrooms",
    "status",
  ],
  bookings: [
    "user_id",
    "apartment_id",
    "rental_type",
    "duration",
    "start_date",
    "end_date",
    "total_amount",
    "status",
  ],
  payments: [
    "booking_id",
    "amount",
    "currency",
    "payment_method",
    "payment_status",
  ],
  access_cards: [
    "card_uid",
    "user_id",
    "claim_status",
    "is_active",
    "created_at",
  ],
};

// Only these fields can be edited through this screen.
const editableFields = {
  profiles: [
    { key: "full_name", type: "text" },
    { key: "phone", type: "text" },
    { key: "avatar_url", type: "text" },
  ],

  apartments: [
    { key: "title", type: "text" },
    { key: "description", type: "multiline" },
    { key: "location", type: "text" },
    { key: "price", type: "number" },
    { key: "daily_rate", type: "number" },
    { key: "bedrooms", type: "number" },
    { key: "bathrooms", type: "number" },
    { key: "status", type: "text" },
    { key: "image_url", type: "text" },
  ],

  bookings: [
    { key: "rental_type", type: "text" },
    { key: "duration", type: "number" },
    { key: "start_date", type: "text" },
    { key: "end_date", type: "text" },
    { key: "status", type: "text" },
  ],

  access_cards: [
    { key: "claim_status", type: "text" },
    { key: "is_active", type: "boolean" },
  ],
};

const formatLabel = (key) => {
  return fieldLabels[key] || key.replace(/_/g, " ");
};

const formatValue = (value, key) => {
  if (value === null || value === undefined || value === "") {
    return "Not provided";
  }

  if (
    key === "created_at" ||
    key === "start_date" ||
    key === "end_date"
  ) {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return key === "created_at"
        ? date.toLocaleString()
        : date.toLocaleDateString();
    }
  }

  if (
    key === "price" ||
    key === "daily_rate" ||
    key === "total_amount" ||
    key === "amount"
  ) {
    const amount = Number(value);

    if (!Number.isNaN(amount)) {
      return `₱${amount.toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
  }

  if (key === "is_active") {
    return value ? "Active" : "Inactive";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
};

const getStatusColor = (value) => {
  const status = String(value).toLowerCase();

  if (
    [
      "active",
      "confirmed",
      "paid",
      "success",
      "available",
      "true",
    ].includes(status)
  ) {
    return {
      text: "#15803D",
      background: "#DCFCE7",
    };
  }

  if (
    [
      "pending",
      "processing",
      "claimed",
    ].includes(status)
  ) {
    return {
      text: "#B45309",
      background: "#FEF3C7",
    };
  }

  if (
    [
      "inactive",
      "cancelled",
      "failed",
      "rejected",
      "unavailable",
      "false",
    ].includes(status)
  ) {
    return {
      text: "#B91C1C",
      background: "#FEE2E2",
    };
  }

  return {
    text: "#475569",
    background: "#F1F5F9",
  };
};

export default function AdminDetailsScreen({ route, navigation }) {
  const section = route.params?.section;
  const config = sections[section];

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [formData, setFormData] = useState({});
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const canEdit = Boolean(editableFields[section]);

  const fetchRecords = useCallback(async () => {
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
  }, [section, config]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchRecords();
    }, [fetchRecords])
  );

  const openEditor = (record) => {
    const fields = editableFields[section];

    if (!fields) return;

    const initialData = {};

    fields.forEach((field) => {
      initialData[field.key] =
        record[field.key] === null ||
        record[field.key] === undefined
          ? field.type === "boolean"
            ? false
            : ""
          : record[field.key];
    });

    setEditingRecord(record);
    setFormData(initialData);
    setEditError("");
    setEditorVisible(true);
  };

  const updateFormField = (key, value) => {
    setFormData((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const saveRecord = async () => {
    if (!editingRecord || !editableFields[section]) return;

    try {
      setSaving(true);
      setEditError("");
      setSuccessMessage("");

      const updates = {};

      for (const field of editableFields[section]) {
        const value = formData[field.key];

        if (field.type === "number") {
          if (value === "" || value === null) {
            throw new Error(
              `${formatLabel(field.key)} cannot be empty.`
            );
          }

          const numberValue = Number(value);

          if (!Number.isFinite(numberValue)) {
            throw new Error(
              `${formatLabel(field.key)} must be a valid number.`
            );
          }

          updates[field.key] = numberValue;
        } else if (field.type === "boolean") {
          updates[field.key] = Boolean(value);
        } else {
          updates[field.key] =
            typeof value === "string" ? value.trim() : value;
        }
      }

      const { error } = await supabase
        .from(section)
        .update(updates)
        .eq("id", editingRecord.id);

      if (error) throw error;

      setEditorVisible(false);
      setEditingRecord(null);
      setFormData({});
      setSuccessMessage("Record updated successfully.");

      await fetchRecords();
    } catch (error) {
      console.error("ADMIN UPDATE ERROR:", error);
      setEditError(error.message || "Unable to update this record.");
    } finally {
      setSaving(false);
    }
  };

  const renderField = (record, key) => {
    if (!(key in record)) return null;

    const value = record[key];

    const isStatus =
      key === "status" ||
      key === "payment_status" ||
      key === "claim_status" ||
      key === "is_active";

    const formattedValue = formatValue(value, key);

    if (isStatus) {
      const statusStyle = getStatusColor(formattedValue);

      return (
        <View key={key} style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>
            {formatLabel(key)}
          </Text>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusStyle.background },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                { color: statusStyle.text },
              ]}
            >
              {formattedValue}
            </Text>
          </View>
        </View>
      );
    }

    return (
      <View key={key} style={styles.fieldRow}>
        <Text style={styles.fieldLabel}>
          {formatLabel(key)}
        </Text>

        <Text style={styles.fieldValue}>
          {formattedValue}
        </Text>
      </View>
    );
  };

  const renderEditorField = (field) => {
    const value = formData[field.key];

    if (field.type === "boolean") {
      return (
        <View key={field.key} style={styles.inputGroup}>
          <Text style={styles.inputLabel}>
            {formatLabel(field.key)}
          </Text>

          <TouchableOpacity
            style={[
              styles.toggleButton,
              value ? styles.toggleActive : styles.toggleInactive,
            ]}
            onPress={() =>
              updateFormField(field.key, !value)
            }
          >
            <Feather
              name={value ? "check-circle" : "x-circle"}
              size={17}
              color={value ? "#15803D" : "#B91C1C"}
            />

            <Text
              style={[
                styles.toggleText,
                { color: value ? "#15803D" : "#B91C1C" },
              ]}
            >
              {value ? "Active" : "Inactive"}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View key={field.key} style={styles.inputGroup}>
        <Text style={styles.inputLabel}>
          {formatLabel(field.key)}
        </Text>

        <TextInput
          style={[
            styles.input,
            field.type === "multiline" && styles.multilineInput,
          ]}
          value={String(value ?? "")}
          onChangeText={(text) =>
            updateFormField(field.key, text)
          }
          placeholder={`Enter ${formatLabel(field.key).toLowerCase()}`}
          placeholderTextColor="#A0AAB8"
          keyboardType={
            field.type === "number" ? "numeric" : "default"
          }
          multiline={field.type === "multiline"}
          textAlignVertical={
            field.type === "multiline" ? "top" : "center"
          }
          editable={!saving}
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Feather name="arrow-left" size={21} color="#172B4D" />
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.title}>
            {config?.title || "Admin Details"}
          </Text>

          <Text style={styles.subtitle}>
            {config?.subtitle || "Database records"}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.refreshButton}
          onPress={() => {
            setRefreshing(true);
            fetchRecords();
          }}
        >
          <Feather name="refresh-cw" size={19} color="#2563EB" />
        </TouchableOpacity>
      </View>

      {/* SUMMARY */}
      <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <View>
            <Text style={styles.summaryLabel}>
              TOTAL RECORDS
            </Text>

            <Text style={styles.summaryCount}>
              {records.length}
            </Text>
          </View>

          <View style={styles.summaryIcon}>
            <Feather
              name={config?.icon || "database"}
              size={25}
              color="#FFFFFF"
            />
          </View>
        </View>

        <View style={styles.summaryBottom}>
          <Feather name="database" size={13} color="#CBD5E1" />
          <Text style={styles.summaryNote}>
            Showing up to 100 records
          </Text>
        </View>
      </View>

      {/* RECORD HEADER */}
      <View style={styles.listHeader}>
        <View>
          <Text style={styles.listTitle}>
            Database Entries
          </Text>

          <Text style={styles.listSubtitle}>
            {records.length} record(s) found
          </Text>
        </View>

        <View
          style={[
            styles.readOnlyBadge,
            canEdit && styles.editableBadge,
          ]}
        >
          <Feather
            name={canEdit ? "edit-2" : "lock"}
            size={11}
            color={canEdit ? "#2563EB" : "#64748B"}
          />

          <Text
            style={[
              styles.readOnlyText,
              canEdit && styles.editableText,
            ]}
          >
            {canEdit ? "EDIT ENABLED" : "READ ONLY"}
          </Text>
        </View>
      </View>

      {/* SUCCESS MESSAGE */}
      {successMessage ? (
        <View style={styles.successBanner}>
          <Feather name="check-circle" size={16} color="#15803D" />
          <Text style={styles.successText}>
            {successMessage}
          </Text>

          <TouchableOpacity onPress={() => setSuccessMessage("")}>
            <Feather name="x" size={16} color="#15803D" />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* CONTENT */}
      {loading ? (
        <View style={styles.messageContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.messageText}>
            Loading database records...
          </Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.messageContainer}>
          <Feather name="alert-circle" size={35} color="#DC2626" />

          <Text style={styles.errorTitle}>
            Unable to Load Records
          </Text>

          <Text style={styles.messageText}>
            {errorMessage}
          </Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setLoading(true);
              fetchRecords();
            }}
          >
            <Feather name="refresh-cw" size={15} color="#FFFFFF" />
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : records.length === 0 ? (
        <View style={styles.messageContainer}>
          <View style={styles.emptyIcon}>
            <Feather name="inbox" size={30} color="#94A3B8" />
          </View>

          <Text style={styles.emptyTitle}>
            No Records Found
          </Text>

          <Text style={styles.messageText}>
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
              colors={["#2563EB"]}
            />
          }
        >
          {records.map((record, index) => (
            <View
              key={String(record.id ?? record.user_id ?? index)}
              style={styles.recordCard}
            >
              <View style={styles.recordHeader}>
                <View style={styles.recordNumberContainer}>
                  <Text style={styles.recordNumber}>
                    #{index + 1}
                  </Text>
                </View>

                <Text style={styles.recordLabel}>
                  DATABASE RECORD
                </Text>

                <Feather
                  name="database"
                  size={15}
                  color="#CBD5E1"
                />
              </View>

              <View style={styles.recordDivider} />

              {(displayFields[section] || []).map((key) =>
                renderField(record, key)
              )}

              {canEdit && (
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => openEditor(record)}
                >
                  <Feather name="edit-2" size={15} color="#FFFFFF" />
                  <Text style={styles.editButtonText}>
                    Edit Record
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))}

          <Text style={styles.footerText}>
            Admin Database Manager
          </Text>
        </ScrollView>
      )}

      {/* EDIT MODAL */}
      <Modal
        visible={editorVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setEditorVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleContainer}>
                <Text style={styles.modalTitle}>
                  Edit Record
                </Text>

                <Text style={styles.modalSubtitle}>
                  Update the permitted information below.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.modalClose}
                disabled={saving}
                onPress={() => setEditorVisible(false)}
              >
                <Feather name="x" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {(editableFields[section] || []).map(renderEditorField)}

              {editError ? (
                <View style={styles.editErrorBox}>
                  <Feather
                    name="alert-circle"
                    size={15}
                    color="#DC2626"
                  />
                  <Text style={styles.editErrorText}>
                    {editError}
                  </Text>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                disabled={saving}
                onPress={() => setEditorVisible(false)}
              >
                <Text style={styles.cancelButtonText}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.saveButton,
                  saving && styles.disabledButton,
                ]}
                disabled={saving}
                onPress={saveRecord}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Feather name="save" size={16} color="#FFFFFF" />
                )}

                <Text style={styles.saveButtonText}>
                  {saving ? "Saving..." : "Save Changes"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    paddingHorizontal: 20,
    paddingVertical: 15,
    gap: 13,
  },

  backButton: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E9EDF4",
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
    fontSize: 11,
    color: "#8995A6",
    marginTop: 4,
  },

  refreshButton: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: "#EAF1FF",
    justifyContent: "center",
    alignItems: "center",
  },

  summary: {
    backgroundColor: "#172B4D",
    marginHorizontal: 20,
    marginTop: 5,
    marginBottom: 17,
    padding: 19,
    borderRadius: 19,
  },

  summaryTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  summaryLabel: {
    color: "#B9C9DF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },

  summaryCount: {
    color: "#FFFFFF",
    fontSize: 35,
    fontWeight: "900",
    marginTop: 4,
  },

  summaryIcon: {
    width: 53,
    height: 53,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.13)",
    justifyContent: "center",
    alignItems: "center",
  },

  summaryBottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 13,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.13)",
  },

  summaryNote: {
    color: "#CBD5E1",
    fontSize: 11,
  },

  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 12,
  },

  listTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#172B4D",
  },

  listSubtitle: {
    fontSize: 11,
    color: "#94A3B8",
    marginTop: 4,
  },

  readOnlyBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E9EEF5",
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 7,
    gap: 5,
  },

  editableBadge: {
    backgroundColor: "#EAF1FF",
  },

  readOnlyText: {
    color: "#64748B",
    fontSize: 9,
    fontWeight: "900",
  },

  editableText: {
    color: "#2563EB",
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

  recordHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  recordNumberContainer: {
    backgroundColor: "#EAF1FF",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },

  recordNumber: {
    color: "#2563EB",
    fontSize: 11,
    fontWeight: "900",
  },

  recordLabel: {
    flex: 1,
    color: "#94A3B8",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  recordDivider: {
    height: 1,
    backgroundColor: "#EEF1F5",
    marginVertical: 13,
  },

  fieldRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#F3F5F8",
  },

  fieldLabel: {
    flex: 0.9,
    color: "#8995A6",
    fontSize: 10,
    fontWeight: "700",
    textTransform: "capitalize",
  },

  fieldValue: {
    flex: 1.3,
    color: "#26364D",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
  },

  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },

  statusText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  editButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#2563EB",
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 15,
  },

  editButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  messageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },

  messageText: {
    color: "#8995A6",
    textAlign: "center",
    fontSize: 12,
    marginTop: 9,
    lineHeight: 19,
  },

  errorTitle: {
    color: "#172B4D",
    fontSize: 17,
    fontWeight: "900",
    marginTop: 12,
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2563EB",
    paddingHorizontal: 17,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 17,
    gap: 8,
  },

  retryText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  emptyIcon: {
    width: 65,
    height: 65,
    borderRadius: 20,
    backgroundColor: "#E9EEF5",
    justifyContent: "center",
    alignItems: "center",
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#172B4D",
    marginTop: 14,
  },

  footerText: {
    color: "#A0AAB8",
    fontSize: 10,
    textAlign: "center",
    marginTop: 7,
  },

  successBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#DCFCE7",
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 11,
    borderRadius: 9,
    gap: 8,
  },

  successText: {
    flex: 1,
    color: "#15803D",
    fontSize: 11,
    fontWeight: "700",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },

  modalContainer: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    overflow: "hidden",
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 19,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },

  modalTitleContainer: {
    flex: 1,
  },

  modalTitle: {
    color: "#172B4D",
    fontSize: 19,
    fontWeight: "900",
  },

  modalSubtitle: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 5,
  },

  modalClose: {
    width: 35,
    height: 35,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },

  modalScroll: {
    paddingHorizontal: 19,
    paddingTop: 15,
  },

  inputGroup: {
    marginBottom: 15,
  },

  inputLabel: {
    color: "#475569",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 7,
  },

  input: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: "#172B4D",
    fontSize: 13,
  },

  multilineInput: {
    minHeight: 90,
    textAlignVertical: "top",
  },

  toggleButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },

  toggleActive: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },

  toggleInactive: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },

  toggleText: {
    fontSize: 12,
    fontWeight: "800",
  },

  editErrorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FEF2F2",
    padding: 11,
    borderRadius: 9,
    marginBottom: 15,
    gap: 8,
  },

  editErrorText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 11,
    lineHeight: 17,
  },

  modalActions: {
    flexDirection: "row",
    padding: 16,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "#EEF1F5",
  },

  cancelButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
  },

  cancelButtonText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "800",
  },

  saveButton: {
    flex: 1.4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    backgroundColor: "#2563EB",
    borderRadius: 10,
  },

  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  disabledButton: {
    opacity: 0.6,
  },
});
