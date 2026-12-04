import { useState, useEffect } from "react";
import axios from "axios";
import { BACKEND_URL } from "./config";
import { formatDobDisplay } from "./utils/dob";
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
                <EmergencyShiftNote appointment={apt} prefix="Emergency shift:" />
                {apt.patient && (
                  <div className="patient-details">
                    <div>
                      <span className="apt-label">Patient:</span> {apt.patient.patientname}
                    </div>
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
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default DoctorPanel;
