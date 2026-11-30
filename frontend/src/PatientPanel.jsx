import { useState, useEffect } from "react";
import axios from "axios";
import { BACKEND_URL } from "./config";

const getTodayDateString = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export function DentalHeroSection({ lang = "en" }) {
  return (
    <div className="nit-news-bar" id="dental-clinic">
      <div className="nit-container nit-news-inner">
        <div className="nit-news-label">
          {lang === "hi" ? "ताज़ा समाचार" : "Latest News"}
        </div>
        <div className="nit-news-marquee-wrap">
          <div className="nit-news-marquee">
            Dental OPD (Dr. Richa Passi) is open for online 30-minute slot booking • Please carry your valid NIT Kurukshetra Medical dairy • Mark &ldquo;I&apos;m Here&rdquo; 5 minutes before your scheduled slot • Emergency dental care available during Health Centre working hours • &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp; Dental OPD (Dr. Richa Passi) is open for online 30-minute slot booking • Please carry your valid NIT Kurukshetra Medical dairy •
          </div>
        </div>
      </div>
    </div>
  );
}

function PatientPanel({
  appointments,
  doctorStatus = "free",
  currentUserId,
  loggedIn,
  initialLoading = false,
  onAppointmentAdded,
  onOpenLogin,
  onNotify,
}) {
  const [selectedDate, setSelectedDate] = useState(getTodayDateString);
  const [selectedTime, setSelectedTime] = useState("");
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [actionError, setActionError] = useState("");
  const [isBooking, setIsBooking] = useState(false);
  const [busyAptId, setBusyAptId] = useState(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const formatShortTime = (dateStr) => {
    return new Date(dateStr).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  // Active (non-completed, non-cancelled, non-expired) appointments on the selected date
  const bookedOnDate = appointments.filter((apt) => {
    if (
      !selectedDate ||
      apt.status === "cancelled" ||
      apt.status === "completed" ||
      apt.status === "expired" ||
      new Date(apt.appointmentEnd) <= new Date()
    ) {
      return false;
    }
    const d = new Date(apt.appointmentStart);
    const aptDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
    return aptDate === selectedDate;
  });

  // Check if chosen date/time is within clinic hours (Mon–Fri, 9:00 AM – 1:00 PM) and does not overlap booked slots
  const getTimeValidationError = () => {
    if (!selectedDate) return "";
    const [year, month, day] = selectedDate.split("-").map(Number);
    const selectedDay = new Date(year, month - 1, day).getDay();

    if (selectedDay === 0 || selectedDay === 6) {
      return "Clinic is closed on Saturday and Sunday. Please select a weekday (Monday – Friday).";
    }

    if (!selectedTime) return "";
    const [hour, minute] = selectedTime.split(":").map(Number);
    const startMinutes = hour * 60 + minute;
    const endMinutes = startMinutes + 30;

    if (startMinutes < 9 * 60 || endMinutes > 13 * 60) {
      return "Appointments can only be booked between 9:00 AM and 1:00 PM (latest start time 12:30 PM for a 30-minute slot).";
    }

    const chosenStart = new Date(year, month - 1, day, hour, minute, 0, 0);
    const chosenEnd = new Date(chosenStart.getTime() + 30 * 60 * 1000);

    const conflict = bookedOnDate.find((apt) => {
      const aptStart = new Date(apt.appointmentStart);
      const aptEnd = new Date(apt.appointmentEnd);
      return aptStart < chosenEnd && aptEnd > chosenStart;
    });

    if (conflict) {
      return `Overlaps with a booked slot (${formatShortTime(conflict.appointmentStart)} – ${formatShortTime(
        conflict.appointmentEnd
      )}).`;
    }

    return "";
  };

  const timeValidationError = getTimeValidationError();

  const handleBookAppointment = async (e) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");

    if (!selectedDate || !selectedTime) {
      setFormError("Please select a date and time");
      return;
    }

    if (timeValidationError) {
      setFormError(timeValidationError);
      return;
    }

    try {
      setIsBooking(true);
      const [year, month, day] = selectedDate.split("-").map(Number);
      const [hour, minute] = selectedTime.split(":").map(Number);
      const startDate = new Date(year, month - 1, day, hour, minute, 0, 0);

      const token = localStorage.getItem("token");
      await axios.post(
        `${BACKEND_URL}/appointments`,
        { appointmentStart: startDate.toISOString() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setFormSuccess("Appointment booked successfully!");
      setSelectedTime("");
      if (onNotify) onNotify("Appointment booked successfully!", "success");
      if (onAppointmentAdded) onAppointmentAdded();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to book appointment";
      setFormError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setIsBooking(false);
    }
  };

  const handleUpdateAppointmentStatus = async (aptId, status, label) => {
    setActionError("");
    try {
      setBusyAptId(aptId);
      const token = localStorage.getItem("token");
      await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onNotify) onNotify(label, "success");
      if (onAppointmentAdded) onAppointmentAdded();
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
      if (onAppointmentAdded) onAppointmentAdded();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to mark as arrived";
      setActionError(msg);
      if (onNotify) onNotify(msg, "error");
    } finally {
      setBusyAptId(null);
    }
  };

  const canMarkArrived = (apt) => {
    if (apt.status !== "scheduled") return false;
    const fiveMinBefore = new Date(apt.appointmentStart).getTime() - 5 * 60 * 1000;
    const endTime = new Date(apt.appointmentEnd).getTime();
    return currentTime >= fiveMinBefore && currentTime <= endTime;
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

  const myAppointments = loggedIn && currentUserId
    ? sortedAppointments.filter((apt) => apt.patient?._id === currentUserId)
    : [];

  const arrivalPromptAppointments = myAppointments.filter(canMarkArrived);

  const formatTime = (dateStr) => {
    return new Date(dateStr).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const statusLabels = {
    free: "Free — Available right now",
    busy: "Busy — Currently in a consultation (Estimated waiting time: 30 minutes)",
    unavailable: "Unavailable — Not available right now",
  };

  return (
    <div className="panel patient-panel" id="appointments-section">
      <div className="panel-header">
        <h1>🏥 Dental OPD — Dr. Richa Passi</h1>
      </div>

      {/* Doctor Availability Banner */}
      <div className={`doctor-status-banner status-${doctorStatus}`}>
        <span className="status-dot" />
        <span>
          <strong>Dr. Richa Passi (Dentist) Status:</strong>{" "}
          {statusLabels[doctorStatus] || doctorStatus}
        </span>
      </div>

      {/* "Are you here?" Arrival Prompt — shown from 5 min before appointment */}
      {loggedIn &&
        arrivalPromptAppointments.map((apt) => (
          <div key={`prompt-${apt._id}`} className="arrival-prompt-banner">
            <div className="arrival-prompt-text">
              <strong>Are you here?</strong> Your appointment (
              {formatShortTime(apt.appointmentStart)} – {formatShortTime(apt.appointmentEnd)}) is
              ready for check-in.
            </div>
            <button
              type="button"
              className="btn btn-arrive btn-sm"
              disabled={busyAptId === apt._id}
              onClick={() => handleMarkArrived(apt._id)}
            >
              {busyAptId === apt._id ? (
                <>
                  <span className="nit-spinner" />
                  Checking in...
                </>
              ) : (
                "Yes, I'm Here"
              )}
            </button>
          </div>
        ))}

      {/* All Appointments Visible as Cards */}
      <div className="card">
        <h2>All Upcoming Appointments</h2>
        {initialLoading ? (
          <div className="nit-loading-state">
            <span className="nit-spinner-lg" />
            <span>Loading dental OPD schedule...</span>
          </div>
        ) : sortedAppointments.length === 0 ? (
          <p className="empty-msg">No appointments scheduled yet.</p>
        ) : (
          <div className="appointment-cards-grid">
            {sortedAppointments.map((apt, idx) => (
              <div key={apt._id} className={`appointment-card status-${apt.status}`}>
                <div className="apt-card-top">
                  <span className="apt-slot-num">Slot #{idx + 1}</span>
                  <span className={`status-badge ${apt.status}`}>{apt.status}</span>
                </div>
                <div className="apt-time">
                  <span className="apt-label">Start:</span> {formatTime(apt.appointmentStart)}
                </div>
                <div className="apt-time">
                  <span className="apt-label">End:</span> {formatTime(apt.appointmentEnd)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* My Appointments — only if logged in */}
      {loggedIn && (
        <div className="card">
          <h2>My Appointments</h2>
          {actionError && <p className="error-msg">{actionError}</p>}
          {myAppointments.length === 0 ? (
            <p className="empty-msg">You have no appointments.</p>
          ) : (
            <div className="appointment-cards-grid">
              {myAppointments.map((apt) => {
                const isBusy = busyAptId === apt._id;
                return (
                  <div key={apt._id} className={`appointment-card status-${apt.status}`}>
                    <div className="apt-time">
                      <span className="apt-label">Start:</span> {formatTime(apt.appointmentStart)}
                    </div>
                    <div className="apt-time">
                      <span className="apt-label">End:</span> {formatTime(apt.appointmentEnd)}
                    </div>
                    <div className="apt-meta">
                      <span className={`status-badge ${apt.status}`}>{apt.status}</span>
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
                            handleUpdateAppointmentStatus(
                              apt._id,
                              "completed",
                              "Appointment marked completed!"
                            )
                          }
                        >
                          {isBusy ? <span className="nit-spinner" /> : "Mark Completed"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdateAppointmentStatus(
                              apt._id,
                              "cancelled",
                              "Appointment cancelled."
                            )
                          }
                        >
                          {isBusy ? <span className="nit-spinner" /> : "Cancel"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Option to Book Appointment — below all appointments */}
      <div className="card form-card" id="book-appointment">
        <h2>Book an Appointment (Dr. Richa Passi)</h2>
        {loggedIn ? (
          <form onSubmit={handleBookAppointment}>
            <label>
              Select Date
              <input
                type="date"
                value={selectedDate}
                min={getTodayDateString()}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setSelectedTime("");
                  setFormError("");
                }}
                disabled={isBooking}
                required
              />
            </label>
            <label>
              Preferred Start Time (30 min slot, 9:00 AM – 1:00 PM, Mon–Fri)
              <input
                type="time"
                value={selectedTime}
                min="09:00"
                max="12:30"
                onChange={(e) => {
                  setSelectedTime(e.target.value);
                  setFormError("");
                }}
                disabled={isBooking}
                required
              />
            </label>
            {bookedOnDate.length > 0 && (
              <div className="booked-slots-note">
                <strong>Already booked on this date:</strong>{" "}
                {bookedOnDate
                  .map(
                    (apt) =>
                      `${formatShortTime(apt.appointmentStart)} – ${formatShortTime(
                        apt.appointmentEnd
                      )}`
                  )
                  .join(", ")}
              </div>
            )}
            {(timeValidationError || formError) && (
              <p className="error-msg">{timeValidationError || formError}</p>
            )}
            {formSuccess && <p className="success-msg">{formSuccess}</p>}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isBooking || Boolean(timeValidationError)}
            >
              {isBooking ? (
                <>
                  <span className="nit-spinner" />
                  Booking Appointment...
                </>
              ) : (
                "Book Appointment"
              )}
            </button>
          </form>
        ) : (
          <div className="book-cta-box">
            <p className="book-cta-text">
              Please login with your NIT Kurukshetra patient account to book a 30-minute dental consultation slot with Dr. Richa Passi.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenLogin}
            >
              Login to Book Appointment
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default PatientPanel;
