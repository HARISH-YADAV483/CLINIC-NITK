import { useState } from "react";
import axios from "axios";
import { BACKEND_URL } from "./config";

function DoctorPanel({
  appointments,
  doctorStatus,
  onDoctorStatusChange,
  onAppointmentAdded,
  onNotify,
}) {
  const [statusError, setStatusError] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(null);
  const [busyAptId, setBusyAptId] = useState(null);

  const handleDoctorStatusChange = async (newStatus) => {
    setStatusError("");
    try {
      setUpdatingStatus(newStatus);
      const token = localStorage.getItem("token");
      const res = await axios.put(
        `${BACKEND_URL}/auth/doctor-status`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onDoctorStatusChange) {
        onDoctorStatusChange(res.data.status);
      }
      if (onNotify) {
        onNotify(`Status updated to ${newStatus.toUpperCase()}.`, "success");
      }
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to update status";
      setStatusError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setUpdatingStatus(null);
    }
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

  const now = new Date();
  const sortedAppointments = appointments
    .filter(
      (apt) =>
        apt.status !== "completed" &&
        apt.status !== "cancelled" &&
        apt.status !== "expired" &&
        new Date(apt.appointmentEnd) > now
    )
    .sort(
      (a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart)
    );

  return (
    <div className="panel doctor-panel">
      <div className="panel-header">
        <h1>🩺 Dr. Richa Passi — Dental Doctor Portal</h1>
      </div>

      {/* Doctor Availability Status */}
      <div className="card doctor-status-card">
        <h2>My Availability Status</h2>
        <div className="status-options">
          {["free", "busy", "unavailable"].map((option) => (
            <button
              key={option}
              type="button"
              disabled={updatingStatus !== null}
              className={`btn status-btn status-btn-${option} ${
                doctorStatus === option ? "active" : ""
              }`}
              onClick={() => handleDoctorStatusChange(option)}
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
          ))}
        </div>
        {statusError && <p className="error-msg">{statusError}</p>}
      </div>

      {/* Appointment List */}
      <div className="card">
        <h2>All Appointments</h2>
        {sortedAppointments.length === 0 ? (
          <p className="empty-msg">No appointments yet.</p>
        ) : (
          <div className="appointment-list">
            {sortedAppointments.map((apt) => (
              <div key={apt._id} className={`appointment-card status-${apt.status}`}>
                <div className="apt-time">
                  <span className="apt-label">Start:</span> {formatTime(apt.appointmentStart)}
                </div>
                <div className="apt-time">
                  <span className="apt-label">End:</span> {formatTime(apt.appointmentEnd)}
                </div>
                {apt.patient && (
                  <div className="patient-details">
                    <div>
                      <span className="apt-label">Patient:</span> {apt.patient.patientname}
                    </div>
                    <div>
                      <span className="apt-label">Contact:</span> {apt.patient.contact}
                    </div>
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
