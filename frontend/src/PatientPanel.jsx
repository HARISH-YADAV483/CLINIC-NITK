import { useState, useEffect } from "react";
import axios from "axios";
import { BACKEND_URL } from "./config";
import { isValidDobDdmmyyyy, formatDobDisplay, formatDobInput } from "./utils/dob";
import { GENDER_OPTIONS, formatGenderDisplay } from "./utils/gender";
import { DISEASE_OPTIONS, resolveDiseaseValue } from "./utils/disease";
import {
  findOverlappingUnavailability,
  formatDateKeyDisplay,
  formatDoctorStatusBannerText,
  formatTime12h,
  getEffectiveDoctorStatus,
  getEstimatedBusyTimeText,
  getTodayIstDateKey,
  getUnavailabilitiesForDate,
  getUpcomingUnavailabilities,
  isClinicOpen,
  isDateFullyUnavailable,
  normalizeDoctorStatusInfo,
} from "./utils/doctorStatus";
import { computeEmergencySchedule } from "./utils/emergencySchedule";
import SimpleTimePicker from "./components/SimpleTimePicker";
import EmergencyShiftBanner, { EmergencyShiftNote } from "./components/EmergencyShiftBanner";
import ExpiredAppointmentBanner from "./components/ExpiredAppointmentBanner";
import AppointmentDateSections from "./components/AppointmentDateSections";

const DEFAULT_APPOINTMENT_DURATION = 10;
const TREATMENT_DURATION_OPTIONS = [10, 15, 20, 25, 30, 35, 40, 45];
const TREATMENT_DURATION_SUGGESTIONS = [
  { label: "Check-up / Medicine", durationText: "10 min", suggestedMinutes: 10 },
  { label: "Filling / Restoration", durationText: "15–20 min", suggestedMinutes: 20 },
  { label: "Scaling / Cleaning", durationText: "20–30 min", suggestedMinutes: 25 },
  { label: "RCT (Root Canal)", durationText: "15-20 min", suggestedMinutes: 20 },
  { label: "Crown / Extraction", durationText: "15-20 min", suggestedMinutes: 20 },
];

const OPD_QUICK_TIME_SLOTS = [
  "09:00",
  "09:30",
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:00",
 
];

const formatMinutesToTime24 = (totalMinutes) => {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const getLatestStartMinutes = (durationMinutes) => 13 * 60 - durationMinutes;

const formatDateInputValue = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getTodayDateString = () => formatDateInputValue(new Date());

const getDefaultBookingDateString = () => {
  const candidate = new Date();
  const currentMinutes = candidate.getHours() * 60 + candidate.getMinutes();

  // Latest default 10-min OPD slot starts at 12:50 PM; advance to next open day if past cutoff or Sunday
  if (candidate.getDay() === 0 || currentMinutes >= getLatestStartMinutes(DEFAULT_APPOINTMENT_DURATION)) {
    candidate.setDate(candidate.getDate() + 1);
  }
  while (candidate.getDay() === 0) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return formatDateInputValue(candidate);
};

export function DentalHeroSection({ lang = "en", loggedIn = false, onOpenLogin }) {
  return (
    <>
      {!loggedIn && (
        <div className="nit-login-notice-banner" role="region" aria-label="Login notice">
          <div className="nit-container nit-login-notice-inner">
            <span className="nit-login-notice-text">
              {lang === "hi"
                ? "अपनी वर्तमान और पिछली अपॉइंटमेंट देखने के लिए लॉगिन करें।"
                : "Login to see your current and previous appointments."}
            </span>
            {onOpenLogin && (
              <button
                type="button"
                className="nit-login-notice-btn"
                onClick={onOpenLogin}
              >
                {lang === "hi" ? "लॉगिन करें" : "Login"}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="nit-news-bar" id="dental-clinic">
        <div className="nit-container nit-news-inner">
          <div className="nit-news-label">
            {lang === "hi" ? "ताज़ा समाचार" : "Latest News"}
          </div>
          <div className="nit-news-marquee-wrap">
            <div className="nit-news-marquee">
              Dental OPD (Dr. Richa Passi) is open for online OPD slot booking (10-min initial visit; custom duration for ongoing treatments) • Please carry your valid NIT Kurukshetra Medical dairy • Mark &ldquo;I&apos;m Here&rdquo; 5 minutes before your scheduled slot • Emergency dental care available during Health Centre working hours • &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp; Dental OPD (Dr. Richa Passi) is open for online OPD slot booking • Please carry your valid NIT Kurukshetra Medical dairy •
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function TreatmentDurationControls({
  isOngoingTreatment,
  selectedDuration,
  onToggleOngoingTreatment,
  onSelectDuration,
  disabled = false,
  showBanner = true,
  idPrefix = "booking",
}) {
  return (
    <>
      {showBanner && (
        <div className="first-visit-banner" role="note">
          <div className="first-visit-banner-title">
            First Visit Notice —  10-Minute Appointment
          </div>
          {/* <p className="first-visit-banner-text">
            On your first visit, generally inspection and medicine will be given, so the
            appointment time is fixed at <strong>10 minutes</strong> (no end time selection).
          </p> */}
        </div>
      )}

      <div className="treatment-option-box">
        <label className="treatment-checkbox-label" htmlFor={`${idPrefix}-ongoing-treatment`}>
          <input
            id={`${idPrefix}-ongoing-treatment`}
            type="checkbox"
            checked={isOngoingTreatment}
            onChange={(e) => onToggleOngoingTreatment(e.target.checked)}
            disabled={disabled}
          />
          <span>
            Is your treatment already going on, or will a treatment start in this appointment?
          </span>
        </label>

        {!isOngoingTreatment ? (
          <p className="treatment-fixed-note">
            Fixed duration: <strong>10 minutes</strong> (check in  above only if your treatment is
            ongoing or starting in this visit).
          </p>
        ) : (
          <div className="treatment-duration-panel">
            <div className="treatment-duration-header">Select Appointment Duration</div>
            <div
              className="treatment-duration-grid"
              role="group"
              aria-label="Appointment duration in minutes"
            >
              {TREATMENT_DURATION_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`treatment-duration-btn${selectedDuration === mins ? " active" : ""}`}
                  onClick={() => onSelectDuration(mins)}
                  disabled={disabled}
                  aria-pressed={selectedDuration === mins}
                >
                  {mins} min
                </button>
              ))}
            </div>

            <div className="treatment-suggestions-box">
              <div className="treatment-suggestions-title">
                Treatment time suggestions (click to select):
              </div>
              <div className="treatment-suggestions-list">
                {TREATMENT_DURATION_SUGGESTIONS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`treatment-suggestion-chip${
                      selectedDuration === item.suggestedMinutes ? " active" : ""
                    }`}
                    onClick={() => onSelectDuration(item.suggestedMinutes)}
                    disabled={disabled}
                  >
                    <strong>{item.label}:</strong> {item.durationText}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ProblemSelectorControls({
  selectedProblem,
  customProblem,
  onSelectProblem,
  onChangeCustomProblem,
  disabled = false,
  idPrefix = "booking",
}) {
  return (
    <div className="problem-option-box">
      <div className="problem-option-header">
        Describe Your Problem <span className="problem-required-mark">*</span>
      </div>
      <div
        className="problem-options-grid"
        role="group"
        aria-label="Describe your dental problem"
      >
        {DISEASE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`problem-option-btn${selectedProblem === opt.value ? " active" : ""}`}
            onClick={() => onSelectProblem(opt.value)}
            disabled={disabled}
            aria-pressed={selectedProblem === opt.value}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {selectedProblem === "other" && (
        <label className="problem-other-label" htmlFor={`${idPrefix}-other-problem`}>
          Please type your problem
          <input
            id={`${idPrefix}-other-problem`}
            type="text"
            maxLength={200}
            placeholder="Describe your dental problem..."
            value={customProblem}
            onChange={(e) => onChangeCustomProblem(e.target.value)}
            disabled={disabled}
            required
          />
        </label>
      )}
    </div>
  );
}

function PatientPanel({
  appointments,
  doctorStatus = "free",
  currentUserId,
  currentUser = null,
  loggedIn,
  initialLoading = false,
  pendingBooking = null,
  expiredPromptAppointment = null,
  expiredActionBusy = null,
  expiredActionError = "",
  onExpiredCompleted,
  onExpiredUnableToVisit,
  onClearPendingBooking,
  onRedirectToLogin,
  onAppointmentAdded,
  onAuthSuccess,
  onUserUpdated,
  onNotify,
}) {
  const hasRestoredPending = Boolean(loggedIn && pendingBooking && currentUser);
  const [selectedDate, setSelectedDate] = useState(() =>
    hasRestoredPending && pendingBooking.selectedDate
      ? pendingBooking.selectedDate
      : getDefaultBookingDateString()
  );
  const [selectedTime, setSelectedTime] = useState(() =>
    hasRestoredPending && pendingBooking.selectedTime ? pendingBooking.selectedTime : ""
  );
  const [isOngoingTreatment, setIsOngoingTreatment] = useState(() =>
    hasRestoredPending ? Boolean(pendingBooking.isOngoingTreatment) : false
  );
  const [selectedDuration, setSelectedDuration] = useState(() =>
    hasRestoredPending && pendingBooking.durationMinutes
      ? Number(pendingBooking.durationMinutes)
      : DEFAULT_APPOINTMENT_DURATION
  );
  const [selectedProblem, setSelectedProblem] = useState(() =>
    hasRestoredPending && pendingBooking.selectedProblem ? pendingBooking.selectedProblem : ""
  );
  const [customProblem, setCustomProblem] = useState(() =>
    hasRestoredPending && pendingBooking.customProblem ? pendingBooking.customProblem : ""
  );
  const [bookingStep, setBookingStep] = useState(() =>
    hasRestoredPending ? "confirm" : "select"
  ); // "select" | "details" | "confirm"
  const [detailsMode, setDetailsMode] = useState("register"); // "register" | "login"
  const [patientUsername, setPatientUsername] = useState(() =>
    hasRestoredPending ? currentUser?.username || "" : ""
  );
  const [patientGender, setPatientGender] = useState(() =>
    hasRestoredPending ? currentUser?.gender || "" : ""
  );
  const [patientContact, setPatientContact] = useState(() =>
    hasRestoredPending && currentUser?.contact !== undefined && currentUser?.contact !== null
      ? String(currentUser.contact)
      : ""
  );
  const [patientDob, setPatientDob] = useState(() =>
    hasRestoredPending && currentUser?.dob ? formatDobDisplay(currentUser.dob) : ""
  );
  const [patientRollnumber, setPatientRollnumber] = useState(() =>
    hasRestoredPending &&
    currentUser?.rollnumber !== undefined &&
    currentUser?.rollnumber !== null
      ? String(currentUser.rollnumber)
      : ""
  );
  const [isEditingTimings, setIsEditingTimings] = useState(false);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [actionError, setActionError] = useState("");
  const [isBooking, setIsBooking] = useState(false);
  const [busyAptId, setBusyAptId] = useState(null);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const doctorStatusInfo = normalizeDoctorStatusInfo(doctorStatus);

  useEffect(() => {
    const intervalMs =
      doctorStatusInfo.emergencyActive || doctorStatusInfo.status === "busy" ? 1000 : 15000;
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    doctorStatusInfo.status,
    doctorStatusInfo.busyUntil,
    doctorStatusInfo.emergencyActive,
    doctorStatusInfo.emergencyStartedAt,
  ]);

  const formatShortTime = (dateStr) => {
    return new Date(dateStr).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const effectiveAppointments = computeEmergencySchedule(appointments, doctorStatusInfo, {
    nowMs: currentTime,
  });

  // Active (non-completed, non-cancelled, non-expired) appointments on the selected date
  const bookedOnDate = effectiveAppointments.filter((apt) => {
    if (
      !selectedDate ||
      apt.status === "cancelled" ||
      apt.status === "completed" ||
      apt.status === "expired" ||
      new Date(apt.appointmentEnd).getTime() <= currentTime
    ) {
      return false;
    }
    const d = new Date(apt.appointmentStart);
    const aptDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
    return aptDate === selectedDate;
  });

  const effectiveDuration = isOngoingTreatment
    ? selectedDuration
    : DEFAULT_APPOINTMENT_DURATION;
  const unavailableOnDate = getUnavailabilitiesForDate(
    doctorStatusInfo,
    selectedDate,
    currentTime
  );
  const upcomingUnavailabilities = getUpcomingUnavailabilities(
    doctorStatusInfo,
    currentTime
  );
  const todayDateKey = getTodayIstDateKey(currentTime);
  const latestStartMinutes = getLatestStartMinutes(effectiveDuration);
  const maxStartTime24 = formatMinutesToTime24(latestStartMinutes);
  const quickTimeSlots = OPD_QUICK_TIME_SLOTS.map((slot) => {
    const [h, m] = slot.split(":").map(Number);
    const slotStartMin = h * 60 + m;
    const overlapsUnavail = Boolean(
      selectedDate &&
        findOverlappingUnavailability(
          doctorStatusInfo,
          selectedDate,
          slotStartMin,
          slotStartMin + effectiveDuration,
          currentTime
        )
    );
    return {
      value: slot,
      disabled: slotStartMin > latestStartMinutes || overlapsUnavail,
    };
  });

  // Check if chosen date/time is within clinic hours (Mon–Sat, 9:00 AM – 1:00 PM) and does not overlap booked slots or doctor unavailability
  const getTimeValidationError = () => {
    if (!selectedDate) return "";
    const [year, month, day] = selectedDate.split("-").map(Number);
    const selectedDay = new Date(year, month - 1, day).getDay();

    if (selectedDay === 0) {
      return "Clinic is closed on Sunday. Please select a day between Monday and Saturday.";
    }

    const nowDate = new Date(currentTime);
    if (selectedDate === formatDateInputValue(nowDate)) {
      const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
      if (nowMinutes > getLatestStartMinutes(DEFAULT_APPOINTMENT_DURATION)) {
        return "OPD booking hours for today (9:00 AM – 1:00 PM) have ended. Please select a future date.";
      }
      if (nowMinutes > latestStartMinutes) {
        return `Not enough time remaining before 1:00 PM today for a ${effectiveDuration}-minute slot. Choose a shorter duration or a future date.`;
      }
    }

    if (isDateFullyUnavailable(doctorStatusInfo, selectedDate, effectiveDuration, currentTime)) {
      const intervalsText = unavailableOnDate
        .map((u) => `${formatTime12h(u.from)} – ${formatTime12h(u.to)}`)
        .join(", ");
      return `Doctor is unavailable on this date (${intervalsText}). Please select another date.`;
    }

    if (!selectedTime) return "";
    const [hour, minute] = selectedTime.split(":").map(Number);
    const startMinutes = hour * 60 + minute;
    const endMinutes = startMinutes + effectiveDuration;

    if (startMinutes < 9 * 60 || endMinutes > 13 * 60) {
      return `Appointments can only be booked between 9:00 AM and 1:00 PM (latest start time ${formatTime12h(
        maxStartTime24
      )} for a ${effectiveDuration}-minute slot).`;
    }

    const chosenStart = new Date(year, month - 1, day, hour, minute, 0, 0);
    const chosenEnd = new Date(chosenStart.getTime() + effectiveDuration * 60 * 1000);

    if (chosenStart.getTime() < currentTime) {
      return "This time slot has already passed. Please select a future date or time.";
    }

    const unavailConflict = findOverlappingUnavailability(
      doctorStatusInfo,
      selectedDate,
      startMinutes,
      endMinutes,
      currentTime
    );
    if (unavailConflict) {
      return `Doctor is unavailable from ${formatTime12h(
        unavailConflict.from
      )} to ${formatTime12h(unavailConflict.to)} on this date. Please choose a different time or date.`;
    }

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

  const syncDetailsFromUser = (user) => {
    setPatientUsername(user?.username || "");
    setPatientGender(user?.gender || "");
    setPatientContact(
      user?.contact !== undefined && user?.contact !== null ? String(user.contact) : ""
    );
    setPatientDob(user?.dob ? formatDobDisplay(user.dob) : "");
    setPatientRollnumber(
      user?.rollnumber !== undefined && user?.rollnumber !== null ? String(user.rollnumber) : ""
    );
  };

  useEffect(() => {
    if (hasRestoredPending && onClearPendingBooking) {
      onClearPendingBooking();
    }
  }, [hasRestoredPending, onClearPendingBooking]);

  const validatePatientDetails = () => {
    if (!patientUsername.trim()) {
      return "Patient name is required";
    }
    if (!patientGender) {
      return "Gender is required";
    }
    const trimmedContact = patientContact.trim();
    if (!trimmedContact) {
      return "Contact number is required";
    }
    if (!/^\d+$/.test(trimmedContact)) {
      return "Contact number must contain digits only";
    }
    const trimmedDob = patientDob.trim();
    if (!trimmedDob) {
      return "DOB (DD/MM/YYYY) is required";
    }
    if (!isValidDobDdmmyyyy(trimmedDob)) {
      return "Please enter a valid DOB in DD/MM/YYYY format";
    }
    const trimmedRoll = patientRollnumber.trim();
    if (trimmedRoll && !/^\d+$/.test(trimmedRoll)) {
      return "Roll number must contain digits only";
    }
    return "";
  };

  const getSelectedSlotWindow = () => {
    if (!selectedDate || !selectedTime) return null;
    const [year, month, day] = selectedDate.split("-").map(Number);
    const [hour, minute] = selectedTime.split(":").map(Number);
    const startDate = new Date(year, month - 1, day, hour, minute, 0, 0);
    const endDate = new Date(startDate.getTime() + effectiveDuration * 60 * 1000);
    return {
      startDate,
      endDate,
      durationMinutes: effectiveDuration,
      formattedDate: startDate.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      formattedStart: formatShortTime(startDate),
      formattedEnd: formatShortTime(endDate),
    };
  };

  const resolvedDisease = resolveDiseaseValue(selectedProblem, customProblem);

  const getProblemValidationError = () => {
    if (!selectedProblem) {
      return "Please select your dental problem";
    }
    if (selectedProblem === "other" && !customProblem.trim()) {
      return "Please describe your dental problem";
    }
    return "";
  };

  const handleToggleOngoingTreatment = (checked) => {
    setIsOngoingTreatment(checked);
    setFormError("");
    setFormSuccess("");
  };

  const handleSelectDuration = (mins) => {
    setSelectedDuration(mins);
    setFormError("");
    setFormSuccess("");
  };

  const handleSelectProblem = (value) => {
    setSelectedProblem(value);
    if (value !== "other") {
      setCustomProblem("");
    }
    setFormError("");
    setFormSuccess("");
  };

  const handleChangeCustomProblem = (value) => {
    setCustomProblem(value);
    setFormError("");
    setFormSuccess("");
  };

  const handleProceedFromSelect = async (e) => {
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

    const problemError = getProblemValidationError();
    if (problemError) {
      setFormError(problemError);
      return;
    }

    if (loggedIn) {
      if (currentUser) {
        syncDetailsFromUser(currentUser);
        setIsEditingTimings(false);
        setIsEditingDetails(false);
        setBookingStep("confirm");
        return;
      }

      try {
        setIsSavingDetails(true);
        const token = localStorage.getItem("token");
        const res = await axios.get(`${BACKEND_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (onUserUpdated) onUserUpdated(res.data);
        syncDetailsFromUser(res.data);
        setIsEditingTimings(false);
        setIsEditingDetails(false);
        setBookingStep("confirm");
      } catch (err) {
        setFormError(err.response?.data?.message || "Failed to load patient details");
      } finally {
        setIsSavingDetails(false);
      }
      return;
    }

    setDetailsMode("register");
    setBookingStep("details");
  };

  const verifyExistingContactForBooking = async (contactValue, dobValue) => {
    const res = await axios.post(`${BACKEND_URL}/auth/check-contact`, {
      contact: Number(contactValue.trim()),
      dob: dobValue.trim(),
    });

    if (res.data?.exists && res.data?.dobMatched) {
      if (onAuthSuccess) onAuthSuccess(res.data);
      syncDetailsFromUser(res.data);
      setIsEditingTimings(false);
      setIsEditingDetails(false);
      setBookingStep("confirm");
      if (onNotify) {
        onNotify("Account found and logged in! Please confirm your booking.", "success");
      }
      return "matched_logged_in";
    }

    if (res.data?.exists && !res.data?.dobMatched) {
      const msg =
        res.data.message ||
        "An account with this contact number already exists. Please enter your correct DOB to login.";
      if (onRedirectToLogin) {
        onRedirectToLogin({
          contact: contactValue.trim(),
          message: msg,
          pendingBooking:
            selectedDate && selectedTime
              ? {
                  selectedDate,
                  selectedTime,
                  isOngoingTreatment,
                  durationMinutes: effectiveDuration,
                  selectedProblem,
                  customProblem,
                }
              : null,
        });
      } else {
        setFormError(msg);
        setDetailsMode("login");
        setBookingStep("details");
      }
      return "mismatch_redirected";
    }

    return "not_found";
  };

  const handleDetailsContinue = async (e) => {
    e.preventDefault();
    setFormError("");

    if (detailsMode === "register") {
      const validationMsg = validatePatientDetails();
      if (validationMsg) {
        setFormError(validationMsg);
        return;
      }

      try {
        setIsSavingDetails(true);
        const outcome = await verifyExistingContactForBooking(patientContact, patientDob);
        if (outcome === "not_found") {
          setIsEditingTimings(false);
          setIsEditingDetails(false);
          setBookingStep("confirm");
        }
      } catch (err) {
        setFormError(err.response?.data?.message || "Failed to verify patient details");
      } finally {
        setIsSavingDetails(false);
      }
      return;
    }

    const trimmedContact = patientContact.trim();
    const trimmedDob = patientDob.trim();
    if (!trimmedContact || !trimmedDob) {
      setFormError("Contact number and DOB (DD/MM/YYYY) are required");
      return;
    }
    if (!/^\d+$/.test(trimmedContact)) {
      setFormError("Contact number must contain digits only");
      return;
    }
    if (!isValidDobDdmmyyyy(trimmedDob)) {
      setFormError("Please enter a valid DOB in DD/MM/YYYY format");
      return;
    }

    try {
      setIsSavingDetails(true);
      const res = await axios.post(`${BACKEND_URL}/auth/login`, {
        contact: Number(trimmedContact),
        dob: trimmedDob,
      });
      if (onAuthSuccess) onAuthSuccess(res.data);
      syncDetailsFromUser(res.data);
      setIsEditingTimings(false);
      setIsEditingDetails(false);
      setBookingStep("confirm");
      if (onNotify) onNotify("Logged in! Review your booking details to confirm.", "success");
    } catch (err) {
      setFormError(err.response?.data?.message || "Login failed");
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleSaveEditedDetails = async () => {
    setFormError("");
    const validationMsg = validatePatientDetails();
    if (validationMsg) {
      setFormError(validationMsg);
      return;
    }

    if (!loggedIn) {
      try {
        setIsSavingDetails(true);
        const outcome = await verifyExistingContactForBooking(patientContact, patientDob);
        if (outcome === "not_found") {
          setIsEditingDetails(false);
        }
      } catch (err) {
        setFormError(err.response?.data?.message || "Failed to verify patient details");
      } finally {
        setIsSavingDetails(false);
      }
      return;
    }

    try {
      setIsSavingDetails(true);
      const token = localStorage.getItem("token");
      const res = await axios.patch(
        `${BACKEND_URL}/auth/me`,
        {
          username: patientUsername.trim(),
          gender: patientGender,
          contact: Number(patientContact.trim()),
          dob: patientDob.trim(),
          rollnumber: patientRollnumber.trim() ? Number(patientRollnumber.trim()) : "",
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onUserUpdated) onUserUpdated(res.data);
      syncDetailsFromUser(res.data);
      setIsEditingDetails(false);
      if (onNotify) onNotify("Patient details updated!", "success");
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to update patient details");
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleConfirmBooking = async () => {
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
    const problemError = getProblemValidationError();
    if (problemError) {
      setFormError(problemError);
      return;
    }

    try {
      setIsBooking(true);
      let token = localStorage.getItem("token");

      if (!loggedIn) {
        const validationMsg = validatePatientDetails();
        if (validationMsg) {
          setFormError(validationMsg);
          setIsBooking(false);
          return;
        }

        const outcome = await verifyExistingContactForBooking(patientContact, patientDob);
        if (outcome !== "not_found") {
          setIsBooking(false);
          return;
        }

        const regRes = await axios.post(`${BACKEND_URL}/auth/register`, {
          username: patientUsername.trim(),
          gender: patientGender,
          contact: Number(patientContact.trim()),
          dob: patientDob.trim(),
          rollnumber: patientRollnumber.trim() ? Number(patientRollnumber.trim()) : undefined,
        });

        token = regRes.data.token;
        if (onAuthSuccess) onAuthSuccess(regRes.data);
      }

      const [year, month, day] = selectedDate.split("-").map(Number);
      const [hour, minute] = selectedTime.split(":").map(Number);
      const startDate = new Date(year, month - 1, day, hour, minute, 0, 0);

      await axios.post(
        `${BACKEND_URL}/appointments`,
        {
          appointmentStart: startDate.toISOString(),
          isOngoingTreatment,
          durationMinutes: effectiveDuration,
          disease: resolvedDisease,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setFormSuccess("Appointment booked successfully!");
      setSelectedTime("");
      setIsOngoingTreatment(false);
      setSelectedDuration(DEFAULT_APPOINTMENT_DURATION);
      setSelectedProblem("");
      setCustomProblem("");
      setBookingStep("select");
      setIsEditingTimings(false);
      setIsEditingDetails(false);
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

  const sortedAppointments = effectiveAppointments
    .filter(
      (apt) =>
        apt.status !== "completed" &&
        apt.status !== "cancelled" &&
        apt.status !== "expired" &&
        new Date(apt.appointmentEnd).getTime() > currentTime
    )
    .sort(
      (a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart)
    );

  const myAppointments = loggedIn && currentUserId
    ? sortedAppointments.filter((apt) => apt.patient?._id === currentUserId)
    : [];

  const emergencyShiftedAppointments = myAppointments.filter(
    (apt) => apt.emergencyAffected
  );

  const arrivalPromptAppointments = myAppointments.filter(canMarkArrived);

  const formatTime = (dateStr) => {
    return new Date(dateStr).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const clinicOpen = isClinicOpen(currentTime);
  const effectiveDoctorStatus = getEffectiveDoctorStatus(doctorStatusInfo, currentTime);
  const estimatedBusyText = getEstimatedBusyTimeText(doctorStatusInfo, currentTime);

  return (
    <div className="panel patient-panel" id="appointments-section">
      <div className="panel-header">
        <h1> Dental OPD — Dr. Richa Passi</h1>
      </div>

      {/* Doctor Availability Banner */}
      <div className={`doctor-status-banner status-${effectiveDoctorStatus}`}>
        <div className="doctor-status-main">
          <span className="status-dot" />
          <span>
            <strong>Dr. Richa Passi (Dentist) Status:</strong>{" "}
            {clinicOpen && doctorStatusInfo.status === "busy" && !doctorStatusInfo.emergencyActive
              ? "Busy — Currently in a consultation"
              : formatDoctorStatusBannerText(doctorStatusInfo, currentTime)}
          </span>
        </div>
        {estimatedBusyText && (
          <div className="estimated-busy-box" aria-live="polite">
            <span className="estimated-busy-label">Estimated Busy Time:</span>{" "}
            <strong className="estimated-busy-value">{estimatedBusyText}</strong>
          </div>
        )}
      </div>

      {upcomingUnavailabilities.length > 0 && (
        <div className="upcoming-unavailability-banner" role="note">
          <div className="upcoming-unavailability-title">
            Upcoming Doctor Unavailability (Appointments cannot be booked during these timings):
          </div>
          <div className="upcoming-unavailability-chips">
            {upcomingUnavailabilities.map((item) => {
              const isToday = item.date === todayDateKey;
              return (
                <span
                  key={item._id || `${item.date}-${item.from}-${item.to}`}
                  className="upcoming-unavailability-chip"
                >
                  <strong>{isToday ? "Today" : formatDateKeyDisplay(item.date)}:</strong>{" "}
                  {formatTime12h(item.from)} – {formatTime12h(item.to)}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Emergency Shift Notification Banner — shown ONLY to affected patients */}
      {loggedIn &&
        emergencyShiftedAppointments.map((apt) => (
          <EmergencyShiftBanner key={`emergency-shift-${apt._id}`} appointment={apt} />
        ))}

      {/* Latest Expired Appointment Notification — ask once whether completed or unable to visit */}
      {loggedIn && expiredPromptAppointment && (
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
        ) : (
          <AppointmentDateSections
            appointments={sortedAppointments}
            nowMs={currentTime}
            layout="grid"
            renderAppointment={(apt, idx) => (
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
            )}
          />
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
            <AppointmentDateSections
              appointments={myAppointments}
              nowMs={currentTime}
              layout="grid"
              emptyTodayText="You have no appointments for today."
              emptyTomorrowText="You have no appointments for tomorrow."
              emptyOtherDatesText="You have no appointments for other dates."
              renderAppointment={(apt) => {
                const isBusy = busyAptId === apt._id;
                return (
                  <div
                    key={apt._id}
                    className={`appointment-card status-${apt.status}${
                      apt.emergencyAffected ? " emergency-shifted-card" : ""
                    }`}
                  >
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
                    <EmergencyShiftNote appointment={apt} />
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
              }}
            />
          )}
        </div>
      )}

      {/* Option to Book Appointment — always visible, even if not logged in */}
      <div className="card form-card" id="book-appointment">
        <h2>Book an Appointment (Dr. Richa Passi)</h2>

        {bookingStep === "select" && (
          <form onSubmit={handleProceedFromSelect}>
            <TreatmentDurationControls
              isOngoingTreatment={isOngoingTreatment}
              selectedDuration={selectedDuration}
              onToggleOngoingTreatment={handleToggleOngoingTreatment}
              onSelectDuration={handleSelectDuration}
              disabled={isBooking || isSavingDetails}
              showBanner
              idPrefix="booking-select"
            />
            <ProblemSelectorControls
              selectedProblem={selectedProblem}
              customProblem={customProblem}
              onSelectProblem={handleSelectProblem}
              onChangeCustomProblem={handleChangeCustomProblem}
              disabled={isBooking || isSavingDetails}
              idPrefix="booking-select"
            />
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
                  setFormSuccess("");
                }}
                disabled={isBooking || isSavingDetails}
                required
              />
            </label>
            <div className="form-field">
              <span className="form-field-label">
                Preferred Start Time ({effectiveDuration} min slot, 9:00 AM – 1:00 PM, Mon–Sat)
              </span>
              <SimpleTimePicker
                idPrefix="booking-time"
                ariaLabel="Preferred Start Time"
                value={selectedTime}
                min="09:00"
                max={maxStartTime24}
                quickTimes={quickTimeSlots}
                onChange={(nextTime) => {
                  setSelectedTime(nextTime);
                  setFormError("");
                  setFormSuccess("");
                }}
                disabled={isBooking || isSavingDetails}
              />
            </div>
            {(() => {
              const slot = getSelectedSlotWindow();
              return slot && !timeValidationError ? (
                <div className="slot-preview-note">
                  <strong>Scheduled Appointment Slot:</strong> {slot.formattedStart} –{" "}
                  {slot.formattedEnd} ({slot.durationMinutes} min)
                </div>
              ) : null;
            })()}
            {unavailableOnDate.length > 0 && (
              <div className="unavailable-slots-note">
                <strong>Doctor unavailable on this date:</strong>{" "}
                {unavailableOnDate
                  .map((u) => `${formatTime12h(u.from)} – ${formatTime12h(u.to)}`)
                  .join(", ")}
              </div>
            )}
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
              disabled={isBooking || isSavingDetails || Boolean(timeValidationError)}
            >
              {isSavingDetails ? (
                <>
                  <span className="nit-spinner" />
                  Loading Details...
                </>
              ) : (
                "Book Appointment"
              )}
            </button>
          </form>
        )}

        {bookingStep === "details" && !loggedIn && (
          <form onSubmit={handleDetailsContinue}>
            {(() => {
              const slot = getSelectedSlotWindow();
              return slot ? (
                <div className="booking-step-summary">
                  <span>
                    <strong>Selected Slot:</strong> {slot.formattedDate} ({slot.formattedStart} –{" "}
                    {slot.formattedEnd})
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setFormError("");
                      setBookingStep("select");
                    }}
                    disabled={isSavingDetails}
                  >
                    Change Time
                  </button>
                </div>
              ) : null;
            })()}

            <div className="booking-mode-tabs">
              <button
                type="button"
                className={`btn btn-sm ${detailsMode === "register" ? "btn-primary" : "btn-secondary"
                  }`}
                onClick={() => {
                  setDetailsMode("register");
                  setFormError("");
                }}
                disabled={isSavingDetails}
              >
                Patient Details (New Registration)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${detailsMode === "login" ? "btn-primary" : "btn-secondary"
                  }`}
                onClick={() => {
                  setDetailsMode("login");
                  setFormError("");
                }}
                disabled={isSavingDetails}
              >
                Already Registered? Login
              </button>
            </div>

            {detailsMode === "register" ? (
              <>
                <label>
                  Patient Name
                  <input
                    type="text"
                    placeholder="Patient name"
                    value={patientUsername}
                    onChange={(e) => {
                      setPatientUsername(e.target.value);
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
                  />
                </label>
                <label>
                  Gender
                  <select
                    value={patientGender}
                    onChange={(e) => {
                      setPatientGender(e.target.value);
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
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
                    placeholder="Contact number"
                    value={patientContact}
                    onChange={(e) => {
                      setPatientContact(e.target.value);
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
                  />
                </label>
                <label>
                  Date of Birth (DD/MM/YYYY)
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="DOB (DD/MM/YYYY)"
                    value={patientDob}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setPatientDob((prev) => formatDobInput(nextVal, prev));
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
                  />
                </label>
                <label>
                  Roll Number (optional)
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Roll number (optional)"
                    value={patientRollnumber}
                    onChange={(e) => {
                      setPatientRollnumber(e.target.value);
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Contact Number
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Contact number"
                    value={patientContact}
                    onChange={(e) => {
                      setPatientContact(e.target.value);
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
                  />
                </label>
                <label>
                  Date of Birth (DD/MM/YYYY)
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="DOB (DD/MM/YYYY)"
                    value={patientDob}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setPatientDob((prev) => formatDobInput(nextVal, prev));
                      setFormError("");
                    }}
                    disabled={isSavingDetails}
                    required
                  />
                </label>
              </>
            )}

            {formError && <p className="error-msg">{formError}</p>}

            <div className="booking-step-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFormError("");
                  setBookingStep("select");
                }}
                disabled={isSavingDetails}
              >
                Back
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSavingDetails}>
                {isSavingDetails ? (
                  <>
                    <span className="nit-spinner" />
                    {detailsMode === "login" ? "Logging in..." : "Continuing..."}
                  </>
                ) : detailsMode === "login" ? (
                  "Login & Review Booking"
                ) : (
                  "Review & Confirm Booking"
                )}
              </button>
            </div>
          </form>
        )}

        {bookingStep === "confirm" && (
          <div className="booking-confirm-wrap">
            <p className="booking-confirm-intro">
              Please review your booking timings and patient details before confirming.
            </p>

            <div className="booking-confirm-grid">
              {/* Booking Timings Card */}
              <div className="booking-confirm-box">
                <div className="booking-confirm-header">
                  <h3>Booking Timings</h3>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setFormError("");
                      setIsEditingTimings((prev) => !prev);
                    }}
                    disabled={isBooking}
                  >
                    {isEditingTimings ? "Close" : "Edit Timings"}
                  </button>
                </div>

                {!isEditingTimings ? (
                  (() => {
                    const slot = getSelectedSlotWindow();
                    return slot ? (
                      <div className="booking-confirm-list">
                        <div>
                          <strong>Doctor:</strong> Dr. Richa Passi (Dental OPD)
                        </div>
                        <div>
                          <strong>Date:</strong> {slot.formattedDate}
                        </div>
                        <div>
                          <strong>Time Slot:</strong> {slot.formattedStart} – {slot.formattedEnd} (
                          {slot.durationMinutes} min)
                        </div>
                        <div>
                          <strong>Visit Type:</strong>{" "}
                          {isOngoingTreatment
                            ? "Ongoing / Starting Treatment"
                            : "First Visit (Inspection & Medicine)"}
                        </div>
                        <div>
                          <strong>Problem / Disease:</strong> {resolvedDisease || "Not specified"}
                        </div>
                      </div>
                    ) : null;
                  })()
                ) : (
                  <div className="booking-inline-edit">
                    <TreatmentDurationControls
                      isOngoingTreatment={isOngoingTreatment}
                      selectedDuration={selectedDuration}
                      onToggleOngoingTreatment={handleToggleOngoingTreatment}
                      onSelectDuration={handleSelectDuration}
                      disabled={isBooking}
                      showBanner={false}
                      idPrefix="booking-edit"
                    />
                    <ProblemSelectorControls
                      selectedProblem={selectedProblem}
                      customProblem={customProblem}
                      onSelectProblem={handleSelectProblem}
                      onChangeCustomProblem={handleChangeCustomProblem}
                      disabled={isBooking}
                      idPrefix="booking-edit"
                    />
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
                      />
                    </label>
                    <div className="form-field">
                      <span className="form-field-label">
                        Preferred Start Time ({effectiveDuration} min slot, 9:00 AM – 1:00 PM, Mon–Sat)
                      </span>
                      <SimpleTimePicker
                        idPrefix="booking-edit-time"
                        ariaLabel="Preferred Start Time"
                        value={selectedTime}
                        min="09:00"
                        max={maxStartTime24}
                        quickTimes={quickTimeSlots}
                        onChange={(nextTime) => {
                          setSelectedTime(nextTime);
                          setFormError("");
                        }}
                        disabled={isBooking}
                      />
                    </div>
                    {unavailableOnDate.length > 0 && (
                      <div className="unavailable-slots-note">
                        <strong>Doctor unavailable on this date:</strong>{" "}
                        {unavailableOnDate
                          .map((u) => `${formatTime12h(u.from)} – ${formatTime12h(u.to)}`)
                          .join(", ")}
                      </div>
                    )}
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
                    {timeValidationError && <p className="error-msg">{timeValidationError}</p>}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={
                        isBooking ||
                        !selectedDate ||
                        !selectedTime ||
                        Boolean(timeValidationError) ||
                        Boolean(getProblemValidationError())
                      }
                      onClick={() => {
                        const problemError = getProblemValidationError();
                        if (problemError) {
                          setFormError(problemError);
                          return;
                        }
                        setIsEditingTimings(false);
                      }}
                    >
                      Save Timings
                    </button>
                  </div>
                )}
              </div>

              {/* Patient Details Card */}
              <div className="booking-confirm-box">
                <div className="booking-confirm-header">
                  <h3>Patient Details</h3>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setFormError("");
                      if (isEditingDetails && loggedIn && currentUser) {
                        syncDetailsFromUser(currentUser);
                      }
                      setIsEditingDetails((prev) => !prev);
                    }}
                    disabled={isBooking || isSavingDetails}
                  >
                    {isEditingDetails ? "Cancel Edit" : "Edit Details"}
                  </button>
                </div>

                {!isEditingDetails ? (
                  <div className="booking-confirm-list">
                    <div>
                      <strong>Patient Name:</strong> {patientUsername || "—"}
                    </div>
                    <div>
                      <strong>Gender:</strong> {formatGenderDisplay(patientGender) || "Not provided"}
                    </div>
                    <div>
                      <strong>Contact Number:</strong> {patientContact || "—"}
                    </div>
                    <div>
                      <strong>DOB:</strong> {patientDob ? formatDobDisplay(patientDob) : "—"}
                    </div>
                    <div>
                      <strong>Roll Number:</strong> {patientRollnumber || "Not provided"}
                    </div>
                  </div>
                ) : (
                  <div className="booking-inline-edit">
                    <label>
                      Patient Name
                      <input
                        type="text"
                        value={patientUsername}
                        onChange={(e) => {
                          setPatientUsername(e.target.value);
                          setFormError("");
                        }}
                        disabled={isSavingDetails || isBooking}
                      />
                    </label>
                    <label>
                      Gender
                      <select
                        value={patientGender}
                        onChange={(e) => {
                          setPatientGender(e.target.value);
                          setFormError("");
                        }}
                        disabled={isSavingDetails || isBooking}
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
                        value={patientContact}
                        onChange={(e) => {
                          setPatientContact(e.target.value);
                          setFormError("");
                        }}
                        disabled={isSavingDetails || isBooking}
                      />
                    </label>
                    <label>
                      DOB (DD/MM/YYYY)
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="DOB (DD/MM/YYYY)"
                        value={patientDob}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setPatientDob((prev) => formatDobInput(nextVal, prev));
                          setFormError("");
                        }}
                        disabled={isSavingDetails || isBooking}
                      />
                    </label>
                    <label>
                      Roll Number (optional)
                      <input
                        type="text"
                        inputMode="numeric"
                        value={patientRollnumber}
                        onChange={(e) => {
                          setPatientRollnumber(e.target.value);
                          setFormError("");
                        }}
                        disabled={isSavingDetails || isBooking}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isSavingDetails || isBooking}
                      onClick={handleSaveEditedDetails}
                    >
                      {isSavingDetails ? (
                        <>
                          <span className="nit-spinner" />
                          Saving...
                        </>
                      ) : (
                        "Save Details"
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!isEditingTimings && timeValidationError && (
              <p className="error-msg">{timeValidationError}</p>
            )}

            {formError && (
              <div className="booking-error-row">
                <p className="error-msg">{formError}</p>
                {!loggedIn && formError.toLowerCase().includes("exists") && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setFormError("");
                      setDetailsMode("login");
                      setBookingStep("details");
                    }}
                  >
                    Login with Existing Account
                  </button>
                )}
              </div>
            )}

            <div className="booking-step-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFormError("");
                  setIsEditingTimings(false);
                  setIsEditingDetails(false);
                  setBookingStep(loggedIn ? "select" : "details");
                }}
                disabled={isBooking || isSavingDetails}
              >
                Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmBooking}
                disabled={
                  isBooking ||
                  isSavingDetails ||
                  isEditingTimings ||
                  isEditingDetails ||
                  Boolean(timeValidationError)
                }
              >
                {isBooking ? (
                  <>
                    <span className="nit-spinner" />
                    Confirming Booking...
                  </>
                ) : (
                  "Confirm & Book Appointment"
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default PatientPanel;
