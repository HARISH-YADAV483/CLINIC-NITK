import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { BACKEND_URL } from "./config";
import { formatDobDisplay } from "./utils/dob";
import { formatGenderDisplay } from "./utils/gender";
import {
  BUSY_DURATION_OPTIONS,
  formatDoctorStatusBannerText,
  formatTime12h,
  getEffectiveDoctorStatus,
  isClinicOpen,
  normalizeDoctorStatusInfo,
} from "./utils/doctorStatus";
import {
  computeEmergencySchedule,
  getSteppedEmergencyElapsedMs,
} from "./utils/emergencySchedule";
import SimpleTimePicker from "./components/SimpleTimePicker";
import { EmergencyShiftNote } from "./components/EmergencyShiftBanner";

function DoctorPanel({
  appointments,
  doctorStatus,
  onDoctorStatusChange,
  onAppointmentAdded,
  onNotify,
}) {
  const statusInfo = normalizeDoctorStatusInfo(doctorStatus);
  const [activeControl, setActiveControl] = useState(statusInfo.status);
  const [selectedBusyMinutes, setSelectedBusyMinutes] = useState(
    statusInfo.busyMinutes || 30
  );
  const [unavailableFrom, setUnavailableFrom] = useState(
    statusInfo.unavailableFrom || ""
  );
  const [unavailableTo, setUnavailableTo] = useState(
    statusInfo.unavailableTo || ""
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusError, setStatusError] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(null);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [emergencyError, setEmergencyError] = useState("");
  const [busyAptId, setBusyAptId] = useState(null);
  const [prevStatusInfo, setPrevStatusInfo] = useState(statusInfo);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyPatient, setHistoryPatient] = useState(null);
  const [historySourceAptId, setHistorySourceAptId] = useState(null);
  const [historyAppointments, setHistoryAppointments] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyTab, setHistoryTab] = useState("previous");
  const historyRequestIdRef = useRef(0);

  if (
    prevStatusInfo.status !== statusInfo.status ||
    prevStatusInfo.busyMinutes !== statusInfo.busyMinutes ||
    prevStatusInfo.busyUntil !== statusInfo.busyUntil ||
    prevStatusInfo.unavailableFrom !== statusInfo.unavailableFrom ||
    prevStatusInfo.unavailableTo !== statusInfo.unavailableTo
  ) {
    setPrevStatusInfo(statusInfo);
    setActiveControl(statusInfo.status);
    if (statusInfo.busyMinutes) {
      setSelectedBusyMinutes(statusInfo.busyMinutes);
    }
    if (statusInfo.unavailableFrom) {
      setUnavailableFrom(statusInfo.unavailableFrom);
    }
    if (statusInfo.unavailableTo) {
      setUnavailableTo(statusInfo.unavailableTo);
    }
  }
  useEffect(() => {
    if (!historyModalOpen) return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setHistoryModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.paddingRight = prevBodyPaddingRight;
    };
  }, [historyModalOpen]);

  const fetchPatientHistory = async (patientId) => {
    if (!patientId) return;
    const requestId = ++historyRequestIdRef.current;
    setHistoryModalOpen(true);
    setHistoryAppointments([]);
    setHistoryError("");
    setHistoryTab("previous");
    setHistoryLoading(true);

    try {
      const token = localStorage.getItem("token");
      const res = await axios.get(`${BACKEND_URL}/appointments/history/${patientId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (requestId !== historyRequestIdRef.current) return;
      if (res.data?.patient) {
        setHistoryPatient(res.data.patient);
      }
      setHistoryAppointments(
        Array.isArray(res.data?.appointments) ? res.data.appointments : []
      );
    } catch (err) {
      if (requestId !== historyRequestIdRef.current) return;
      const msg = err.response?.data?.message || "Failed to load patient history";
      setHistoryError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      if (requestId === historyRequestIdRef.current) {
        setHistoryLoading(false);
      }
    }
  };

  const handleOpenPatientHistory = (apt) => {
    if (!apt.patient?._id) return;
    setHistoryPatient(apt.patient);
    setHistorySourceAptId(apt._id);
    fetchPatientHistory(apt.patient._id);
  };

  const handleClosePatientHistory = () => {
    historyRequestIdRef.current += 1;
    setHistoryModalOpen(false);
  };
  useEffect(() => {
    const intervalMs =
      statusInfo.emergencyActive || statusInfo.status === "busy" ? 1000 : 15000;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [statusInfo.status, statusInfo.busyUntil, statusInfo.emergencyActive, statusInfo.emergencyStartedAt]);

  const submitDoctorStatus = async (payload, successMsg) => {
    setStatusError("");
    try {
      setUpdatingStatus(payload.status);
      const token = localStorage.getItem("token");
      const res = await axios.put(
        `${BACKEND_URL}/auth/doctor-status`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const normalized = normalizeDoctorStatusInfo(res.data);
      if (onDoctorStatusChange) {
        onDoctorStatusChange(normalized);
      }
      if (onNotify) {
        onNotify(successMsg, "success");
      }
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to update status";
      setStatusError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleStatusButtonClick = (option) => {
    setStatusError("");
    setActiveControl(option);
    if (option === "free") {
      submitDoctorStatus({ status: "free" }, "Status updated to FREE.");
    }
  };

  const handleConfirmBusy = (e) => {
    e.preventDefault();
    const minutes = Number(selectedBusyMinutes);
    if (!BUSY_DURATION_OPTIONS.includes(minutes)) {
      setStatusError("Please select a valid busy duration.");
      return;
    }
    submitDoctorStatus(
      { status: "busy", busyMinutes: minutes },
      `Status updated: Busy for ${minutes} minutes.`
    );
  };

  const handleConfirmUnavailable = (e) => {
    e.preventDefault();
    if (!unavailableFrom || !unavailableTo) {
      setStatusError("Please select both start and end times for unavailability.");
      return;
    }
    if (unavailableTo <= unavailableFrom) {
      setStatusError("Unavailability end time must be after start time.");
      return;
    }
    submitDoctorStatus(
      {
        status: "unavailable",
        unavailableFrom,
        unavailableTo,
      },
      `Status updated: Unavailable from ${formatTime12h(unavailableFrom)} to ${formatTime12h(unavailableTo)}.`
    );
  };

  const getExactBusyCountdown = () => {
    if (statusInfo.status !== "busy" || !statusInfo.busyUntil) return null;
    const diffMs = new Date(statusInfo.busyUntil).getTime() - nowMs;
    if (diffMs <= 0) return "0m 00s";
    const rawSec = Math.ceil(diffMs / 1000);
    const totalSec = statusInfo.busyMinutes
      ? Math.min(statusInfo.busyMinutes * 60, rawSec)
      : rawSec;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  };

  const handleStartEmergency = async () => {
    setEmergencyError("");
    try {
      setEmergencyBusy(true);
      const token = localStorage.getItem("token");
      const res = await axios.post(
        `${BACKEND_URL}/appointments/emergency/start`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.doctorStatus && onDoctorStatusChange) {
        onDoctorStatusChange(normalizeDoctorStatusInfo(res.data.doctorStatus));
      }
      if (onAppointmentAdded) {
        onAppointmentAdded();
      }
      if (onNotify) {
        onNotify("Emergency mode activated. Affected appointments paused.", "success");
      }
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to start emergency";
      setEmergencyError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setEmergencyBusy(false);
    }
  };

  const handleEndEmergency = async () => {
    setEmergencyError("");
    try {
      setEmergencyBusy(true);
      const token = localStorage.getItem("token");
      const res = await axios.post(
        `${BACKEND_URL}/appointments/emergency/end`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.doctorStatus && onDoctorStatusChange) {
        onDoctorStatusChange(normalizeDoctorStatusInfo(res.data.doctorStatus));
      }
      if (onAppointmentAdded) {
        onAppointmentAdded();
      }
      if (onNotify) {
        onNotify("Emergency ended. Affected appointments have been rescheduled.", "success");
      }
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to end emergency";
      setEmergencyError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setEmergencyBusy(false);
    }
  };

  const getEmergencyElapsedClock = () => {
    if (!statusInfo.emergencyActive || !statusInfo.emergencyStartedAt) return null;
    const diffMs = Math.max(0, nowMs - new Date(statusInfo.emergencyStartedAt).getTime());
    const totalSec = Math.floor(diffMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  };

  const handleMarkCompleted = async (aptId) => {
    try {
      setBusyAptId(aptId);
      const token = localStorage.getItem("token");
      await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}`,
        { status: "completed" },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onNotify) onNotify("Appointment marked as completed!", "success");
      if (onAppointmentAdded) onAppointmentAdded();
    } catch (err) {
      console.error("Failed to mark appointment completed", err);
      if (onNotify) onNotify("Failed to mark appointment completed", "error");
    } finally {
      setBusyAptId(null);
    }
  };

  const formatTime = (dateStr) => {
    return new Date(dateStr).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const formatShortTime = (dateStr) => {
    return new Date(dateStr).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const effectiveAppointments = computeEmergencySchedule(appointments, statusInfo, {
    nowMs,
  });

  const sortedAppointments = effectiveAppointments
    .filter(
      (apt) =>
        apt.status !== "completed" &&
        apt.status !== "cancelled" &&
        apt.status !== "expired" &&
        new Date(apt.appointmentEnd).getTime() > nowMs
    )
    .sort(
      (a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart)
    );

  const clinicOpen = isClinicOpen(nowMs);
  const effectiveBannerStatus = getEffectiveDoctorStatus(statusInfo, nowMs);
  const exactCountdown = getExactBusyCountdown();
  const emergencyElapsedClock = getEmergencyElapsedClock();
  const steppedEmergencyMinutes = statusInfo.emergencyActive
    ? Math.round(getSteppedEmergencyElapsedMs(statusInfo.emergencyStartedAt, nowMs) / 60000)
    : 0;
  const affectedCount = sortedAppointments.filter((apt) => apt.emergencyAffected).length;

  const getHistoryCategory = (apt) => {
    if (apt.status === "completed") return "completed";
    if (apt.status === "expired") return "expired";
    if (new Date(apt.appointmentEnd).getTime() <= nowMs) return "expired";
    return "upcoming";
  };

  const visibleHistoryAppointments = historyAppointments.filter(
    (apt) => apt.status !== "cancelled"
  );

  const historyWithSchedule = computeEmergencySchedule(visibleHistoryAppointments, statusInfo, {
    nowMs,
  }).sort((a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart));

  const previousHistory = historyWithSchedule.filter(
    (apt) => getHistoryCategory(apt) !== "upcoming"
  );
  const completedHistory = historyWithSchedule.filter(
    (apt) => getHistoryCategory(apt) === "completed"
  );
  const expiredHistory = historyWithSchedule.filter(
    (apt) => getHistoryCategory(apt) === "expired"
  );
  const upcomingHistory = historyWithSchedule
    .filter((apt) => getHistoryCategory(apt) === "upcoming")
    .sort((a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart));

  const displayedHistory =
    historyTab === "previous"
      ? previousHistory
      : historyTab === "completed"
        ? completedHistory
        : historyTab === "expired"
          ? expiredHistory
          : historyTab === "upcoming"
            ? upcomingHistory
            : historyWithSchedule;

  const getHistoryEmptyMessage = () => {
    if (historyTab === "previous") return "No previous appointments found for this patient.";
    if (historyTab === "completed") return "No completed appointments found.";
    if (historyTab === "expired") return "No expired appointments found.";
    if (historyTab === "upcoming") return "No upcoming appointments found.";
    return "No appointments found for this patient.";
  };

  return (
    <div className="panel doctor-panel">
      <div className="panel-header">
        <h1>🩺 Dr. Richa Passi — Dental Doctor Portal</h1>
      </div>

      {/* Doctor Availability Status */}
      <div className="card doctor-status-card">
        <h2>My Availability Status</h2>

        <div className={`doctor-status-banner status-${effectiveBannerStatus} doctor-current-status-banner`}>
          <span className="status-dot" />
          <span>
            <strong>Patient Portal View:</strong>{" "}
            {formatDoctorStatusBannerText(statusInfo, nowMs)}
            {statusInfo.emergencyActive && emergencyElapsedClock && (
              <span className="doctor-countdown-chip"> ({emergencyElapsedClock} elapsed)</span>
            )}
            {!statusInfo.emergencyActive && clinicOpen && exactCountdown && statusInfo.status === "busy" && (
              <span className="doctor-countdown-chip"> ({exactCountdown} remaining)</span>
            )}
          </span>
        </div>

        <div className="status-options">
          {["free", "busy", "unavailable"].map((option) => {
            const isCurrent = statusInfo.emergencyActive
              ? option === "busy"
              : statusInfo.status === option;
            const isSelectedTab = !statusInfo.emergencyActive && activeControl === option;
            return (
              <button
                key={option}
                type="button"
                disabled={updatingStatus !== null || statusInfo.emergencyActive}
                className={`btn status-btn status-btn-${option} ${
                  isCurrent ? "active" : ""
                } ${isSelectedTab && !isCurrent ? "selected-pending" : ""}`}
                onClick={() => handleStatusButtonClick(option)}
              >
                {updatingStatus === option ? (
                  <>
                    <span className="nit-spinner dark" />
                    Updating...
                  </>
                ) : (
                  option.charAt(0).toUpperCase() + option.slice(1)
                )}
              </button>
            );
          })}
        </div>

        {!statusInfo.emergencyActive && activeControl === "busy" && (
          <form className="status-config-panel status-config-busy" onSubmit={handleConfirmBusy}>
            <div className="status-config-fields">
              <label className="status-config-label">
                {statusInfo.status === "busy" ? "Change Busy Duration" : "Select Busy Duration"}
                <select
                  value={selectedBusyMinutes}
                  onChange={(e) => {
                    setSelectedBusyMinutes(Number(e.target.value));
                    setStatusError("");
                  }}
                  disabled={updatingStatus !== null}
                >
                  {BUSY_DURATION_OPTIONS.map((mins) => (
                    <option key={mins} value={mins}>
                      {mins} minutes
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="btn btn-primary btn-sm status-config-submit"
                disabled={updatingStatus !== null}
              >
                {updatingStatus === "busy" ? (
                  <>
                    <span className="nit-spinner" />
                    Saving...
                  </>
                ) : statusInfo.status === "busy" ? (
                  "Update Busy Time"
                ) : (
                  "Mark as Busy"
                )}
              </button>
            </div>
            <p className="status-config-hint">
              Patients will see a live countdown of remaining busy time (updated automatically without refreshing).
            </p>
          </form>
        )}

        {!statusInfo.emergencyActive && activeControl === "unavailable" && (
          <form
            className="status-config-panel status-config-unavailable"
            onSubmit={handleConfirmUnavailable}
          >
            <div className="status-config-fields">
              <div className="status-config-label">
                <span className="form-field-label">Unavailable From</span>
                <SimpleTimePicker
                  idPrefix="unavailable-from"
                  ariaLabel="Unavailable From"
                  value={unavailableFrom}
                  onChange={(nextTime) => {
                    setUnavailableFrom(nextTime);
                    setStatusError("");
                  }}
                  disabled={updatingStatus !== null}
                />
              </div>
              <div className="status-config-label">
                <span className="form-field-label">Unavailable To</span>
                <SimpleTimePicker
                  idPrefix="unavailable-to"
                  ariaLabel="Unavailable To"
                  value={unavailableTo}
                  onChange={(nextTime) => {
                    setUnavailableTo(nextTime);
                    setStatusError("");
                  }}
                  disabled={updatingStatus !== null}
                />
              </div>
              <button
                type="submit"
                className="btn btn-danger btn-sm status-config-submit"
                disabled={updatingStatus !== null}
              >
                {updatingStatus === "unavailable" ? (
                  <>
                    <span className="nit-spinner" />
                    Saving...
                  </>
                ) : statusInfo.status === "unavailable" ? (
                  "Update Unavailability"
                ) : (
                  "Mark as Unavailable"
                )}
              </button>
            </div>
            <p className="status-config-hint">
              This unavailability time interval will be displayed live on the patient portal.
            </p>
          </form>
        )}

        {statusError && <p className="error-msg">{statusError}</p>}
      </div>

      {/* Emergency Patient Control */}
      <div className={`card emergency-control-card ${statusInfo.emergencyActive ? "is-active" : ""}`}>
        <div className="emergency-control-header">
          <div>
            <h2>Emergency Patient Mode</h2>
            <p className="emergency-control-desc">
              {statusInfo.emergencyActive
                ? "Emergency examination is in progress. Overlapping appointments shift dynamically every 2 minutes until you mark Emergency Over."
                : "If an emergency patient arrives, click Emergency to pause the current slot and automatically shift overlapping appointments when finished."}
            </p>
          </div>
          {!statusInfo.emergencyActive ? (
            <button
              type="button"
              className="btn btn-emergency"
              disabled={emergencyBusy}
              onClick={handleStartEmergency}
            >
              {emergencyBusy ? (
                <>
                  <span className="nit-spinner" />
                  Starting...
                </>
              ) : (
                "🚨 Emergency"
              )}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-emergency-over"
              disabled={emergencyBusy}
              onClick={handleEndEmergency}
            >
              {emergencyBusy ? (
                <>
                  <span className="nit-spinner" />
                  Updating Schedule...
                </>
              ) : (
                "✅ Emergency Over"
              )}
            </button>
          )}
        </div>

        {statusInfo.emergencyActive && (
          <div className="emergency-live-stats">
            <div className="emergency-stat-pill">
              <span className="emergency-stat-label">Started:</span>{" "}
              <strong>{formatShortTime(statusInfo.emergencyStartedAt)}</strong>
            </div>
            <div className="emergency-stat-pill">
              <span className="emergency-stat-label">Elapsed:</span>{" "}
              <strong>{emergencyElapsedClock}</strong>
            </div>
            <div className="emergency-stat-pill">
              <span className="emergency-stat-label">Dynamic 2-min Shift:</span>{" "}
              <strong>+{steppedEmergencyMinutes} min</strong>
            </div>
            <div className="emergency-stat-pill">
              <span className="emergency-stat-label">Affected Appointments:</span>{" "}
              <strong>{affectedCount}</strong>
            </div>
          </div>
        )}

        {emergencyError && <p className="error-msg">{emergencyError}</p>}
      </div>

      {/* Appointment List */}
      <div className="card">
        <h2>All Appointments</h2>
        {sortedAppointments.length === 0 ? (
          <p className="empty-msg">No appointments yet.</p>
        ) : (
          <div className="appointment-list">
            {sortedAppointments.map((apt) => (
              <div key={apt._id} className={`appointment-card status-${apt.status}${apt.emergencyAffected ? " emergency-shifted-card" : ""}`}>
                <div className="apt-time">
                  <span className="apt-label">Start:</span> {formatTime(apt.appointmentStart)}
                </div>
                <div className="apt-time">
                  <span className="apt-label">End:</span> {formatTime(apt.appointmentEnd)}
                </div>
                {apt.disease && (
                  <div className="apt-disease">
                    <span className="apt-label">Problem / Disease:</span> {apt.disease}
                  </div>
                )}
                <EmergencyShiftNote appointment={apt} prefix="Emergency shift:" />
                {apt.patient && (
                  <div className="patient-details">
                    <div>
                      <span className="apt-label">Patient:</span> {apt.patient.patientname}
                    </div>
                    {apt.patient.gender && (
                      <div>
                        <span className="apt-label">Gender:</span> {formatGenderDisplay(apt.patient.gender)}
                      </div>
                    )}
                    <div>
                      <span className="apt-label">Contact:</span> {apt.patient.contact}
                    </div>
                    {apt.patient.dob && (
                      <div>
                        <span className="apt-label">DOB:</span> {formatDobDisplay(apt.patient.dob)}
                      </div>
                    )}
                    {apt.patient.rollnumber && (
                      <div>
                        <span className="apt-label">Roll No:</span> {apt.patient.rollnumber}
                      </div>
                    )}
                    
                  </div>
                )}
                <div className="apt-meta">
                  <span className={`status-badge ${apt.status}`}>
                    {apt.status === "arrived" ? "ARRIVED — Waiting" : apt.status}
                  </span>
                  <div className="apt-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!apt.patient?._id}
                      onClick={() => handleOpenPatientHistory(apt)}
                    >
                      Patient History
                    </button>
                    {apt.status !== "completed" && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={busyAptId === apt._id}
                        onClick={() => handleMarkCompleted(apt._id)}
                      >
                        {busyAptId === apt._id ? (
                          <>
                            <span className="nit-spinner" />
                            Updating...
                          </>
                        ) : (
                          "Mark Completed"
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {historyModalOpen && (
        <div
          className="history-modal-backdrop"
          role="presentation"
          onClick={handleClosePatientHistory}
        >
          <div
            className="history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="patient-history-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="history-modal-header">
              <div>
                <h2 id="patient-history-modal-title">
                  Patient Appointment History
                </h2>
                {historyPatient && (
                  <p className="history-modal-subtitle">
                    {historyPatient.patientname || "Patient"}
                    {historyPatient.gender ? ` • ${formatGenderDisplay(historyPatient.gender)}` : ""}
                    {historyPatient.rollnumber ? ` • Roll #${historyPatient.rollnumber}` : ""}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="history-modal-close"
                aria-label="Close patient history"
                onClick={handleClosePatientHistory}
              >
                ✕
              </button>
            </div>

            {historyPatient && (
              <div className="history-patient-summary">
                <div className="history-summary-item">
                  <span className="history-summary-label">Patient</span>
                  <span className="history-summary-value">
                    {historyPatient.patientname || "—"}
                  </span>
                </div>
                <div className="history-summary-item">
                  <span className="history-summary-label">Gender</span>
                  <span className="history-summary-value">
                    {formatGenderDisplay(historyPatient.gender) || "Not provided"}
                  </span>
                </div>
                <div className="history-summary-item">
                  <span className="history-summary-label">Contact</span>
                  <span className="history-summary-value">
                    {historyPatient.contact ?? "—"}
                  </span>
                </div>
                <div className="history-summary-item">
                  <span className="history-summary-label">DOB</span>
                  <span className="history-summary-value">
                    {historyPatient.dob ? formatDobDisplay(historyPatient.dob) : "—"}
                  </span>
                </div>
                <div className="history-summary-item">
                  <span className="history-summary-label">Roll No</span>
                  <span className="history-summary-value">
                    {historyPatient.rollnumber || "Not provided"}
                  </span>
                </div>
              </div>
            )}

            <div className="history-modal-body">
              {historyLoading ? (
                <div className="nit-loading-state">
                  <span className="nit-spinner-lg" />
                  <span>Loading patient appointment history...</span>
                </div>
              ) : historyError ? (
                <div className="profile-error-box">
                  <p className="error-msg">{historyError}</p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => fetchPatientHistory(historyPatient?._id)}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <>
                  <div className="profile-filter-tabs history-filter-tabs">
                    {[
                      { id: "previous", label: `Previous (${previousHistory.length})`, cls: "" },
                      { id: "completed", label: `Completed (${completedHistory.length})`, cls: "tab-completed" },
                      { id: "expired", label: `Expired (${expiredHistory.length})`, cls: "tab-expired" },
                      { id: "upcoming", label: `Upcoming (${upcomingHistory.length})`, cls: "tab-current" },
                      { id: "all", label: `All (${historyWithSchedule.length})`, cls: "" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`profile-tab-btn ${tab.cls}${
                          historyTab === tab.id ? " active" : ""
                        }`}
                        onClick={() => setHistoryTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {displayedHistory.length === 0 ? (
                    <p className="empty-msg">{getHistoryEmptyMessage()}</p>
                  ) : (
                    <div className="history-appointment-list">
                      {displayedHistory.map((apt) => {
                        const category = getHistoryCategory(apt);
                        const statusClass =
                          category === "upcoming"
                            ? apt.status === "arrived"
                              ? "arrived"
                              : "scheduled"
                            : category;
                        const statusLabel =
                          category === "upcoming"
                            ? apt.status === "arrived"
                              ? "Upcoming • Arrived"
                              : "Upcoming • Scheduled"
                            : category === "completed"
                              ? "Completed"
                              : "Expired";
                        const durationMins = apt.durationMinutes || 10;

                        return (
                          <div
                            key={apt._id}
                            className={`appointment-card status-${statusClass}${
                              apt.emergencyAffected && category === "upcoming"
                                ? " emergency-shifted-card"
                                : ""
                            }`}
                          >
                            <div className="apt-card-top">
                              <div className="history-card-badges">
                                <span className={`status-badge ${statusClass}`}>
                                  {statusLabel}
                                </span>
                                <span className="history-visit-pill">
                                  {apt.isOngoingTreatment
                                    ? `Treatment (${durationMins} min)`
                                    : `First Visit (${durationMins} min)`}
                                </span>
                                {apt._id === historySourceAptId && (
                                  <span className="history-current-tag">Selected Slot</span>
                                )}
                              </div>
                            </div>
                            <div className="apt-time">
                              <span className="apt-label">Start:</span>{" "}
                              {formatTime(apt.appointmentStart)}
                            </div>
                            <div className="apt-time">
                              <span className="apt-label">End:</span>{" "}
                              {formatTime(apt.appointmentEnd)}
                            </div>
                            {apt.disease && (
                              <div className="apt-disease">
                                <span className="apt-label">Problem / Disease:</span> {apt.disease}
                              </div>
                            )}
                            {apt.emergencyAffected && apt.originalAppointmentStart && (
                              <EmergencyShiftNote
                                appointment={apt}
                                prefix={
                                  category === "upcoming" ? "Emergency shift:" : "Shifted:"
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="history-modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClosePatientHistory}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DoctorPanel;
