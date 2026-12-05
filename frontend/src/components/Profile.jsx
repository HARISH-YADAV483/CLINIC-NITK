import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { BACKEND_URL } from "../config";
import { isValidDobDdmmyyyy, formatDobDisplay, formatDobInput } from "../utils/dob";
import { GENDER_OPTIONS, formatGenderDisplay } from "../utils/gender";
import { normalizeDoctorStatusInfo } from "../utils/doctorStatus";
import { computeEmergencySchedule } from "../utils/emergencySchedule";
import EmergencyShiftBanner, { EmergencyShiftNote } from "./EmergencyShiftBanner";
import ExpiredAppointmentBanner from "./ExpiredAppointmentBanner";

const formatDateTime = (dateStr) =>
  new Date(dateStr).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const getAppointmentCategory = (apt, nowMs) => {
  if (apt.status === "cancelled") return "cancelled";
  if (apt.status === "completed") return "completed";
  if (apt.status === "expired") return "expired";
  if (new Date(apt.appointmentEnd).getTime() <= nowMs) return "expired";
  return "current";
};

function Profile({
  currentUser = null,
  currentUserId = null,
  appointments = [],
  myAppointmentsVersion = 0,
  doctorStatus = null,
  expiredPromptAppointment = null,
  expiredActionBusy = null,
  expiredActionError = "",
  onExpiredCompleted,
  onExpiredUnableToVisit,
  onBack,
  onUserUpdated,
  onAppointmentUpdated,
  onNotify,
}) {
  const [myAppointments, setMyAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [activeTab, setActiveTab] = useState("all"); // "all" | "current" | "completed" | "cancelled" | "expired"
  const [busyAptId, setBusyAptId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  // Optional profile editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editUsername, setEditUsername] = useState("");
  const [editGender, setEditGender] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editDob, setEditDob] = useState("");
  const [editRollnumber, setEditRollnumber] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");

  const doctorStatusInfo = normalizeDoctorStatusInfo(doctorStatus);

  useEffect(() => {
    const intervalMs = doctorStatusInfo.emergencyActive ? 1000 : 15000;
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [doctorStatusInfo.emergencyActive, doctorStatusInfo.emergencyStartedAt]);

  const syncEditFormFromUser = () => {
    setEditUsername(currentUser?.username || "");
    setEditGender(currentUser?.gender || "");
    setEditContact(
      currentUser?.contact !== undefined && currentUser?.contact !== null
        ? String(currentUser.contact)
        : ""
    );
    setEditDob(currentUser?.dob ? formatDobDisplay(currentUser.dob) : "");
    setEditRollnumber(
      currentUser?.rollnumber !== undefined && currentUser?.rollnumber !== null
        ? String(currentUser.rollnumber)
        : ""
    );
  };

  const fetchMyAppointments = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const res = await axios.get(`${BACKEND_URL}/appointments/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setFetchError("");
      setMyAppointments(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setFetchError(err.response?.data?.message || "Failed to load your appointments");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem("token");
    if (!token) return;

    axios
      .get(`${BACKEND_URL}/appointments/my`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (cancelled) return;
        setFetchError("");
        setMyAppointments(Array.isArray(res.data) ? res.data : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(err.response?.data?.message || "Failed to load your appointments");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.contact, appointments, myAppointmentsVersion]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError("");

    const trimmedUsername = editUsername.trim();
    const trimmedContact = editContact.trim();
    const trimmedDob = editDob.trim();
    const trimmedRoll = editRollnumber.trim();

    if (!trimmedUsername) {
      setProfileError("Name is required");
      return;
    }
    if (currentUser?.role !== "doctor" && !editGender) {
      setProfileError("Please select gender");
      return;
    }
    if (!trimmedContact || !/^\d+$/.test(trimmedContact)) {
      setProfileError("Contact number must contain digits only");
      return;
    }
    if (!isValidDobDdmmyyyy(trimmedDob)) {
      setProfileError("Please enter a valid DOB in DD/MM/YYYY format");
      return;
    }
    if (trimmedRoll && !/^\d+$/.test(trimmedRoll)) {
      setProfileError("Roll number must contain digits only");
      return;
    }

    try {
      setIsSavingProfile(true);
      const token = localStorage.getItem("token");
      const res = await axios.patch(
        `${BACKEND_URL}/auth/me`,
        {
          username: trimmedUsername,
          gender: editGender,
          contact: Number(trimmedContact),
          dob: trimmedDob,
          rollnumber: trimmedRoll ? Number(trimmedRoll) : "",
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onUserUpdated) onUserUpdated(res.data);
      setIsEditing(false);
      if (onNotify) onNotify("Profile updated successfully!", "success");
      fetchMyAppointments();
    } catch (err) {
      setProfileError(err.response?.data?.message || "Failed to update profile");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const canMarkArrived = (apt) => {
    if (apt.status !== "scheduled") return false;
    const fiveMinBefore = new Date(apt.appointmentStart).getTime() - 5 * 60 * 1000;
    const endTime = new Date(apt.appointmentEnd).getTime();
    return currentTime >= fiveMinBefore && currentTime <= endTime;
  };

  const handleUpdateStatus = async (aptId, status, successMsg) => {
    setActionError("");
    try {
      setBusyAptId(aptId);
      const token = localStorage.getItem("token");
      await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onNotify) onNotify(successMsg, "success");
      await fetchMyAppointments();
      if (onAppointmentUpdated) onAppointmentUpdated();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to update appointment";
      setActionError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setBusyAptId(null);
    }
  };

  const handleMarkArrived = async (aptId) => {
    setActionError("");
    try {
      setBusyAptId(aptId);
      const token = localStorage.getItem("token");
      await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}/arrived`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onNotify) onNotify("Marked as arrived! Please wait for your turn.", "success");
      await fetchMyAppointments();
      if (onAppointmentUpdated) onAppointmentUpdated();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to mark as arrived";
      setActionError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setBusyAptId(null);
    }
  };

  const userContactStr =
    currentUser?.contact !== undefined && currentUser?.contact !== null
      ? String(currentUser.contact)
      : null;

  const contactMatchedRaw = userContactStr
    ? myAppointments.filter((apt) => String(apt.patient?.contact ?? "") === userContactStr)
    : myAppointments;

  const contactMatchedAppointments = computeEmergencySchedule(
    contactMatchedRaw,
    doctorStatusInfo,
    { nowMs: currentTime }
  );

  const currentAppointments = contactMatchedAppointments
    .filter((apt) => getAppointmentCategory(apt, currentTime) === "current")
    .sort((a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart));

  const emergencyShiftedCurrent = currentAppointments.filter((apt) => apt.emergencyAffected);

  const completedAppointments = contactMatchedAppointments
    .filter((apt) => getAppointmentCategory(apt, currentTime) === "completed")
    .sort((a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart));

  const cancelledAppointments = contactMatchedAppointments
    .filter((apt) => getAppointmentCategory(apt, currentTime) === "cancelled")
    .sort((a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart));

  const expiredAppointments = contactMatchedAppointments
    .filter((apt) => getAppointmentCategory(apt, currentTime) === "expired")
    .sort((a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart));

  const renderAppointmentCard = (apt) => {
    const category = getAppointmentCategory(apt, currentTime);
    const isBusy = busyAptId === apt._id;
    const isOwner = apt.patient?._id === (currentUserId || currentUser?.userId);
    const badgeStatusClass =
      category === "current"
        ? apt.status === "arrived"
          ? "arrived"
          : "scheduled"
        : category;

    const categoryBadgeLabel =
      category === "current"
        ? apt.status === "arrived"
          ? "Current • Arrived"
          : "Current • Scheduled"
        : category === "completed"
          ? "Completed"
          : category === "cancelled"
            ? "Cancelled"
            : "Expired";

    return (
      <div key={apt._id} className={`appointment-card status-${badgeStatusClass}${apt.emergencyAffected && category === "current" ? " emergency-shifted-card" : ""}`}>
        <div className="apt-card-top">
          <span className={`status-badge ${badgeStatusClass}`}>{categoryBadgeLabel}</span>
          {apt.patient?.rollnumber && (
            <span className="profile-apt-roll">Roll #{apt.patient.rollnumber}</span>
          )}
        </div>
        <div className="apt-time">
          <span className="apt-label">Start:</span> {formatDateTime(apt.appointmentStart)}
        </div>
        <div className="apt-time">
          <span className="apt-label">End:</span> {formatDateTime(apt.appointmentEnd)}
        </div>
        {apt.disease && (
          <div className="apt-disease">
            <span className="apt-label">Problem / Disease:</span> {apt.disease}
          </div>
        )}
        {category === "current" && <EmergencyShiftNote appointment={apt} />}
        {apt.patient && (
          <div className="profile-apt-patient">
            <span>
              <strong>Patient:</strong> {apt.patient.patientname}
            </span>
            {apt.patient.gender && (
              <span>
                <strong>Gender:</strong> {formatGenderDisplay(apt.patient.gender)}
              </span>
            )}
            <span>
              <strong>Contact:</strong> {apt.patient.contact}
            </span>
          </div>
        )}

        {category === "current" && isOwner && (
          <div className="apt-meta">
            <div className="apt-actions">
              {canMarkArrived(apt) && (
                <button
                  type="button"
                  className="btn btn-arrive btn-sm"
                  disabled={isBusy}
                  onClick={() => handleMarkArrived(apt._id)}
                >
                  {isBusy ? <span className="nit-spinner" /> : "I'm Here (Arrived)"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-success btn-sm"
                disabled={isBusy}
                onClick={() =>
                  handleUpdateStatus(apt._id, "completed", "Appointment marked completed!")
                }
              >
                {isBusy ? <span className="nit-spinner" /> : "Mark Completed"}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={isBusy}
                onClick={() =>
                  handleUpdateStatus(apt._id, "cancelled", "Appointment cancelled.")
                }
              >
                {isBusy ? <span className="nit-spinner" /> : "Cancel"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderSection = (title, list, emptyText) => (
    <div className="profile-apt-section">
      <div className="profile-section-heading">
        <h3>{title}</h3>
        <span className="profile-count-pill">{list.length}</span>
      </div>
      {list.length === 0 ? (
        <p className="empty-msg">{emptyText}</p>
      ) : (
        <div className="appointment-cards-grid">{list.map(renderAppointmentCard)}</div>
      )}
    </div>
  );

  return (
    <div className="panel profile-panel">
      <div className="panel-header profile-panel-header">
        <h1> My Profile &amp; Appointments</h1>
      </div>

      {emergencyShiftedCurrent.map((apt) => (
        <EmergencyShiftBanner key={`profile-emergency-${apt._id}`} appointment={apt} />
      ))}

      {expiredPromptAppointment && (
        <ExpiredAppointmentBanner
          appointment={expiredPromptAppointment}
          busyAction={
            expiredActionBusy?.id === expiredPromptAppointment._id
              ? expiredActionBusy.action
              : null
          }
          error={expiredActionError}
          onCompleted={onExpiredCompleted}
          onUnableToVisit={onExpiredUnableToVisit}
        />
      )}

      {/* User Details Card */}
      <div className="card">
        <div className="booking-confirm-header">
          <h2>Account Information</h2>
          {currentUser && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setProfileError("");
                if (!isEditing) {
                  syncEditFormFromUser();
                }
                setIsEditing((prev) => !prev);
              }}
              disabled={isSavingProfile}
            >
              {isEditing ? "Cancel" : "Edit Profile"}
            </button>
          )}
        </div>

        {!currentUser ? (
          <div className="nit-loading-state">
            <span className="nit-spinner-lg" />
            <span>Loading profile details...</span>
          </div>
        ) : !isEditing ? (
          <div className="profile-info-grid">
            <div className="profile-info-item">
              <span className="profile-info-label">Name</span>
              <span className="profile-info-value">{currentUser.username || "—"}</span>
            </div>
            <div className="profile-info-item">
              <span className="profile-info-label">Gender</span>
              <span className="profile-info-value">
                {formatGenderDisplay(currentUser.gender) || "Not provided"}
              </span>
            </div>
            <div className="profile-info-item">
              <span className="profile-info-label">Contact Number</span>
              <span className="profile-info-value">{currentUser.contact ?? "—"}</span>
            </div>
            <div className="profile-info-item">
              <span className="profile-info-label">Date of Birth</span>
              <span className="profile-info-value">
                {currentUser.dob ? formatDobDisplay(currentUser.dob) : "—"}
              </span>
            </div>
            <div className="profile-info-item">
              <span className="profile-info-label">Roll Number</span>
              <span className="profile-info-value">
                {currentUser.rollnumber || "Not provided"}
              </span>
            </div>
            <div className="profile-info-item">
              <span className="profile-info-label">Role</span>
              <span className="profile-info-value">
                {currentUser.role === "doctor" ? "Doctor" : "Patient"}
              </span>
            </div>
          </div>
        ) : (
          <form className="profile-edit-form" onSubmit={handleSaveProfile}>
            <div className="profile-edit-grid">
              <label>
                Name / Username
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => {
                    setEditUsername(e.target.value);
                    setProfileError("");
                  }}
                  disabled={isSavingProfile}
                  required
                />
              </label>
              <label>
                Gender
                <select
                  value={editGender}
                  onChange={(e) => {
                    setEditGender(e.target.value);
                    setProfileError("");
                  }}
                  disabled={isSavingProfile}
                  required={currentUser?.role !== "doctor"}
                >
                  <option value="">Select gender</option>
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Contact Number
                <input
                  type="text"
                  inputMode="numeric"
                  value={editContact}
                  onChange={(e) => {
                    setEditContact(e.target.value);
                    setProfileError("");
                  }}
                  disabled={isSavingProfile}
                  required
                />
              </label>
              <label>
                Date of Birth (DD/MM/YYYY)
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="DD/MM/YYYY"
                  value={editDob}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setEditDob((prev) => formatDobInput(nextVal, prev));
                    setProfileError("");
                  }}
                  disabled={isSavingProfile}
                  required
                />
              </label>
              <label>
                Roll Number (optional)
                <input
                  type="text"
                  inputMode="numeric"
                  value={editRollnumber}
                  onChange={(e) => {
                    setEditRollnumber(e.target.value);
                    setProfileError("");
                  }}
                  disabled={isSavingProfile}
                />
              </label>
            </div>
            {profileError && <p className="error-msg">{profileError}</p>}
            <div className="booking-step-actions">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSavingProfile}
              >
                {isSavingProfile ? (
                  <>
                    <span className="nit-spinner" />
                    Saving...
                  </>
                ) : (
                  "Save Changes"
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Appointment History Card */}
      <div className="card">
        <div className="booking-confirm-header">
          <h2>
            My Appointments History
            {userContactStr ? ` (Contact: ${userContactStr})` : ""}
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setLoading(true);
              fetchMyAppointments();
            }}
            disabled={loading}
          >
            Refresh
          </button>
        </div>

        {/* Category Summary & Filter Tabs */}
        <div className="profile-filter-tabs" role="tablist" aria-label="Appointment categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            className={`profile-tab-btn ${activeTab === "all" ? "active" : ""}`}
            onClick={() => setActiveTab("all")}
          >
            All ({contactMatchedAppointments.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "current"}
            className={`profile-tab-btn tab-current ${activeTab === "current" ? "active" : ""}`}
            onClick={() => setActiveTab("current")}
          >
            Current ({currentAppointments.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "completed"}
            className={`profile-tab-btn tab-completed ${
              activeTab === "completed" ? "active" : ""
            }`}
            onClick={() => setActiveTab("completed")}
          >
            Completed ({completedAppointments.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cancelled"}
            className={`profile-tab-btn tab-cancelled ${
              activeTab === "cancelled" ? "active" : ""
            }`}
            onClick={() => setActiveTab("cancelled")}
          >
            Cancelled ({cancelledAppointments.length})
          </button>
          {expiredAppointments.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "expired"}
              className={`profile-tab-btn tab-expired ${activeTab === "expired" ? "active" : ""}`}
              onClick={() => setActiveTab("expired")}
            >
              Expired ({expiredAppointments.length})
            </button>
          )}
        </div>

        {actionError && <p className="error-msg">{actionError}</p>}

        {loading ? (
          <div className="nit-loading-state">
            <span className="nit-spinner-lg" />
            <span>Loading your appointment history...</span>
          </div>
        ) : fetchError ? (
          <div className="profile-error-box">
            <p className="error-msg">{fetchError}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLoading(true);
                fetchMyAppointments();
              }}
            >
              Retry
            </button>
          </div>
        ) : activeTab === "all" ? (
          <div className="profile-sections-stack">
            {renderSection(
              "Current Appointments",
              currentAppointments,
              "No current or upcoming appointments."
            )}
            {renderSection(
              "Completed Appointments",
              completedAppointments,
              "No completed appointments yet."
            )}
            {renderSection(
              "Cancelled Appointments",
              cancelledAppointments,
              "No cancelled appointments."
            )}
            {expiredAppointments.length > 0 &&
              renderSection(
                "Expired Appointments",
                expiredAppointments,
                "No expired appointments."
              )}
          </div>
        ) : activeTab === "current" ? (
          renderSection(
            "Current Appointments",
            currentAppointments,
            "No current or upcoming appointments."
          )
        ) : activeTab === "completed" ? (
          renderSection(
            "Completed Appointments",
            completedAppointments,
            "No completed appointments yet."
          )
        ) : activeTab === "cancelled" ? (
          renderSection(
            "Cancelled Appointments",
            cancelledAppointments,
            "No cancelled appointments."
          )
        ) : (
          renderSection(
            "Expired Appointments",
            expiredAppointments,
            "No expired appointments."
          )
        )}
      </div>
    </div>
  );
}

export default Profile;
