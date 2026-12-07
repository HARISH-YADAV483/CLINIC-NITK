import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import io from "socket.io-client";
import "./App.css";
import PatientPanel, { DentalHeroSection } from "./PatientPanel";
import DoctorPanel from "./DoctorPanel";
import Profile from "./components/Profile";
import { NitHeader, NitFooter } from "./components/NitHeader";
import { BACKEND_URL } from "./config";
import { isValidDobDdmmyyyy, formatDobInput } from "./utils/dob";
import { GENDER_OPTIONS } from "./utils/gender";
import {
  DEFAULT_DOCTOR_STATUS_INFO,
  normalizeDoctorStatusInfo,
} from "./utils/doctorStatus";
import { getLatestExpiredPromptAppointment } from "./utils/expiredAppointment";

function HealthCentreInfoCards() {
  return (
    <section className="nit-info-grid" id="timings">
      <div className="nit-info-card">
        <h3> Dental Wing — Dr. Richa Passi</h3>
        <ul>
          <li> Dental Surgeon (BDS), Institute Health Centre</li>
          <li>Routine Dental Check-ups, Scaling &amp; Preventive Care</li>
          <li>Root Canal,  All type of Restorations &amp; Emergency Dental Relief</li>
          <li>Crown and Bridge</li>
        </ul>
      </div>
      <div className="nit-info-card">
        <h3> Health Centre OPD Timings</h3>
        <ul>
          <li>Monday – Saturday: 9:00 AM – 1:00 PM</li>
          <li>  Sunday: Closed (No Bookings)</li>
          <li>24x7 Medical Emergency &amp; Ambulance Support</li>
          <li>Desk Helpline: +91-94678-44800</li>
        </ul>
      </div>
      <div className="nit-info-card" id="guidelines">
        <h3> Guidelines for Students &amp; Staff</h3>
        <ul>
          <li>Carry your NIT KKR Institute Medical dairy</li>
          <li>Arrive 5 minutes prior &amp; click &ldquo;I&apos;m Here&rdquo; check-in</li>
          <li>Cancel slots in advance if unable to attend</li>
          <li>Official queries: registrar@nitkkr.ac.in</li>
        </ul>
      </div>
    </section>
  );
}

function App() {
  const [lang, setLang] = useState("en");
  const [showLoginPage, setShowLoginPage] = useState(false);
  const [showProfilePage, setShowProfilePage] = useState(false);
  const [isDoctor, setIsDoctor] = useState(false);
  const [username, setUsername] = useState("");
  const [gender, setGender] = useState("");
  const [contact, setContact] = useState("");
  const [dob, setDob] = useState("");
  const [rollnumber, setRollnumber] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [userId, setUserId] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [logoutCount, setLogoutCount] = useState(0);
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [appointments, setAppointments] = useState([]);
  const [myAppointments, setMyAppointments] = useState([]);
  const [myAppointmentsVersion, setMyAppointmentsVersion] = useState(0);
  const [promptNowMs, setPromptNowMs] = useState(() => Date.now());
  const [expiredActionBusy, setExpiredActionBusy] = useState(null);
  const [expiredActionError, setExpiredActionError] = useState("");
  const [doctorStatus, setDoctorStatus] = useState(() => ({
    ...DEFAULT_DOCTOR_STATUS_INFO,
  }));
  const [pendingBooking, setPendingBooking] = useState(null);
  const socketRef = useRef(null);
  const authStateRef = useRef({
    loggedIn: false,
    isDoctor: false,
    userId: null,
    contact: null,
  });
  const expirySyncedIdsRef = useRef(new Set());
  const appointmentsRequestIdRef = useRef(0);

  useEffect(() => {
    authStateRef.current = {
      loggedIn,
      isDoctor,
      userId,
      contact: currentUser?.contact ?? null,
    };
  }, [loggedIn, isDoctor, userId, currentUser?.contact]);

  const isUserAppointment = useCallback((apt) => {
    const { loggedIn: isLoggedIn, isDoctor: docRole, userId: uid, contact: userContact } =
      authStateRef.current;
    if (!isLoggedIn || docRole || !apt) return false;
    const aptPatientId = apt.patient?._id || apt.patient;
    if (uid && aptPatientId && String(aptPatientId) === String(uid)) return true;
    if (
      userContact !== null &&
      userContact !== undefined &&
      apt.patient?.contact !== undefined &&
      apt.patient?.contact !== null
    ) {
      return String(apt.patient.contact) === String(userContact);
    }
    return false;
  }, []);

  const fetchAppointments = useCallback(async () => {
    const requestId = ++appointmentsRequestIdRef.current;
    try {
      const token = localStorage.getItem("token");
      const res = await axios.get(`${BACKEND_URL}/appointments`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (requestId !== appointmentsRequestIdRef.current) return;
      setAppointments(res.data);
    } catch (err) {
      if (requestId !== appointmentsRequestIdRef.current) return;
      console.error("Failed to fetch appointments", err);
    } finally {
      if (requestId === appointmentsRequestIdRef.current) {
        setInitialLoading(false);
        setAppointmentsLoading(false);
      }
    }
  }, []);

  const fetchMyAppointments = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setMyAppointments([]);
      return;
    }
    try {
      const res = await axios.get(`${BACKEND_URL}/appointments/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMyAppointments(Array.isArray(res.data) ? res.data : []);
      setMyAppointmentsVersion((v) => v + 1);
      setPromptNowMs(Date.now());
    } catch (err) {
      console.error("Failed to fetch my appointments", err);
    }
  }, []);

  const refreshAllAppointments = useCallback(() => {
    fetchAppointments();
    if (authStateRef.current.loggedIn && !authStateRef.current.isDoctor) {
      fetchMyAppointments();
    }
  }, [fetchAppointments, fetchMyAppointments]);

  const fetchDoctorStatus = useCallback(async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/auth/doctor-status`);
      setDoctorStatus(normalizeDoctorStatusInfo(res.data));
    } catch (err) {
      console.error("Failed to fetch doctor status", err);
    }
  }, []);

  const showToast = (message, type = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // ── Restore session from localStorage on mount ──
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      try {
        // Decode the JWT payload (base64) to get id, role, and exp
        const payload = JSON.parse(atob(token.split(".")[1]));
        // Check the token hasn't expired
        if (payload.exp && payload.exp * 1000 > Date.now()) {
          setUserId(payload.id);
          setIsDoctor(payload.role === "doctor");
          setLoggedIn(true);
          axios
            .get(`${BACKEND_URL}/auth/me`, {
              headers: { Authorization: `Bearer ${token}` },
            })
            .then((res) => {
              setCurrentUser(res.data);
            })
            .catch((err) => {
              if (err.response?.status === 401 || err.response?.status === 404) {
                localStorage.removeItem("token");
                setLoggedIn(false);
                setUserId(null);
                setIsDoctor(false);
                setCurrentUser(null);
              }
            });
        } else {
          // Token expired — clean up
          localStorage.removeItem("token");
        }
      } catch {
        // Malformed token — clean up
        localStorage.removeItem("token");
      }
    }
  }, []);

  // Fetch all appointments and doctor status on mount
  useEffect(() => {
    fetchAppointments();
    fetchDoctorStatus();
  }, [fetchAppointments, fetchDoctorStatus]);

  // ── Socket.IO connection (created once, reconnects automatically) ──
  useEffect(() => {
    const socket = io(BACKEND_URL, {
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("Socket connected:", socket.id);
      fetchDoctorStatus();
      fetchAppointments();
      if (authStateRef.current.loggedIn && !authStateRef.current.isDoctor) {
        fetchMyAppointments();
      }
    });

    socket.on("disconnect", (reason) => {
      console.log("Socket disconnected:", reason);
    });

    socket.on("connect_error", (err) => {
      console.error("Socket connection error:", err.message);
    });

    socket.on("newAppointment", (appointment) => {
      setAppointments((prev) => {
        if (prev.some((a) => a._id === appointment._id)) return prev;
        return [...prev, appointment].sort(
          (a, b) => new Date(a.appointmentStart) - new Date(b.appointmentStart)
        );
      });
      if (isUserAppointment(appointment)) {
        setMyAppointments((prev) => {
          if (prev.some((a) => a._id === appointment._id)) return prev;
          return [appointment, ...prev].sort(
            (a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart)
          );
        });
        setMyAppointmentsVersion((v) => v + 1);
      }
      if (authStateRef.current.loggedIn) {
        fetchAppointments();
        if (!authStateRef.current.isDoctor) {
          fetchMyAppointments();
        }
      }
    });

    socket.on("appointmentUpdated", (updated) => {
      setAppointments((prev) =>
        prev.map((a) =>
          a._id === updated._id
            ? { ...updated, disease: updated.disease !== undefined ? updated.disease : a.disease }
            : a
        )
      );
      setMyAppointments((prev) => {
        const exists = prev.some((a) => a._id === updated._id);
        if (exists) {
          return prev.map((a) =>
            a._id === updated._id
              ? { ...updated, disease: updated.disease !== undefined ? updated.disease : a.disease }
              : a
          );
        }
        if (isUserAppointment(updated)) {
          return [updated, ...prev].sort(
            (a, b) => new Date(b.appointmentStart) - new Date(a.appointmentStart)
          );
        }
        return prev;
      });
      setMyAppointmentsVersion((v) => v + 1);
      if (authStateRef.current.loggedIn) {
        fetchAppointments();
        if (!authStateRef.current.isDoctor) {
          fetchMyAppointments();
        }
      }
    });

    socket.on("appointmentRemoved", ({ id }) => {
      setAppointments((prev) => prev.filter((a) => a._id !== id));
      setMyAppointments((prev) => prev.filter((a) => a._id !== id));
      setMyAppointmentsVersion((v) => v + 1);
    });

    socket.on("doctorStatusChanged", (payload) => {
      setDoctorStatus(normalizeDoctorStatusInfo(payload));
    });

    return () => {
      socket.disconnect();
    };
  }, [fetchAppointments, fetchDoctorStatus, fetchMyAppointments, isUserAppointment]);

  useEffect(() => {
    fetchAppointments();
    if (loggedIn && !isDoctor) {
      fetchMyAppointments();
    } else {
      expirySyncedIdsRef.current.clear();
    }
  }, [loggedIn, isDoctor, userId, currentUser?.contact, fetchAppointments, fetchMyAppointments]);

  useEffect(() => {
    if (!loggedIn || isDoctor) return;

    const activeEnds = myAppointments
      .filter(
        (apt) =>
          apt.status !== "completed" &&
          apt.status !== "cancelled" &&
          apt.status !== "expired"
      )
      .map((apt) => new Date(apt.appointmentEnd).getTime())
      .filter((ms) => !Number.isNaN(ms) && ms > promptNowMs);

    const nextEndMs = activeEnds.length > 0 ? Math.min(...activeEnds) : null;
    const delayMs =
      nextEndMs !== null
        ? Math.max(500, Math.min(15000, nextEndMs - promptNowMs + 500))
        : 15000;

    const timer = setTimeout(() => {
      setPromptNowMs(Date.now());
    }, delayMs);

    return () => clearTimeout(timer);
  }, [loggedIn, isDoctor, myAppointments, promptNowMs]);

  const latestExpiredPrompt =
    loggedIn && !isDoctor
      ? getLatestExpiredPromptAppointment(myAppointments, doctorStatus, promptNowMs)
      : null;

  useEffect(() => {
    if (!loggedIn || isDoctor || !latestExpiredPrompt) return;
    if (
      latestExpiredPrompt.status !== "expired" &&
      !expirySyncedIdsRef.current.has(latestExpiredPrompt._id)
    ) {
      expirySyncedIdsRef.current.add(latestExpiredPrompt._id);
      fetchMyAppointments();
    }
  }, [loggedIn, isDoctor, latestExpiredPrompt, fetchMyAppointments]);

  const handleLogin = async () => {
    try {
      setError("");
      const trimmedContact = contact.trim();
      const trimmedDob = dob.trim();
      if (!trimmedContact || !trimmedDob) {
        setError("Contact number and DOB (DD/MM/YYYY) are required");
        return;
      }
      if (!/^\d+$/.test(trimmedContact)) {
        setError("Contact number must contain digits only");
        return;
      }
      if (!isValidDobDdmmyyyy(trimmedDob)) {
        setError("Please enter a valid DOB in DD/MM/YYYY format");
        return;
      }

      setAuthLoading(true);
      const res = await axios.post(`${BACKEND_URL}/auth/login`, {
        contact: Number(trimmedContact),
        dob: trimmedDob,
      });
      localStorage.setItem("token", res.data.token);
      setUserId(res.data.userId);
      setCurrentUser({
        userId: res.data.userId,
        username: res.data.username,
        gender: res.data.gender,
        role: res.data.role,
        contact: res.data.contact,
        dob: res.data.dob,
        rollnumber: res.data.rollnumber,
      });
      if (res.data.role === "doctor") {
        setIsDoctor(true);
        setAppointmentsLoading(true);
      }
      setLoggedIn(true);
      setShowLoginPage(false);
      setShowProfilePage(false);
      showToast("Logged in successfully! Welcome to NIT KKR Health Centre.", "success");
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async () => {
    try {
      setError("");
      const trimmedUsername = username.trim();
      const trimmedContact = contact.trim();
      const trimmedDob = dob.trim();
      const trimmedRoll = rollnumber.trim();

      if (!trimmedUsername) {
        setError("Username is required");
        return;
      }
      if (!gender) {
        setError("Please select gender");
        return;
      }
      if (!trimmedContact || !/^\d+$/.test(trimmedContact)) {
        setError("Valid numeric contact number is required");
        return;
      }
      if (!isValidDobDdmmyyyy(trimmedDob)) {
        setError("Please enter a valid DOB in DD/MM/YYYY format");
        return;
      }
      if (trimmedRoll && !/^\d+$/.test(trimmedRoll)) {
        setError("Roll number must contain digits only");
        return;
      }

      setAuthLoading(true);
      await axios.post(`${BACKEND_URL}/auth/register`, {
        username: trimmedUsername,
        gender,
        contact: Number(trimmedContact),
        dob: trimmedDob,
        rollnumber: trimmedRoll ? Number(trimmedRoll) : undefined,
      });
      setIsRegister(false);
      setError("Registered! Please login with your contact number and DOB.");
      showToast("Registered successfully! Please login.", "success");
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSuccess = (authData) => {
    if (authData?.token) {
      localStorage.setItem("token", authData.token);
    }
    setUserId(authData.userId);
    setCurrentUser({
      userId: authData.userId,
      username: authData.username,
      gender: authData.gender,
      role: authData.role,
      contact: authData.contact,
      dob: authData.dob,
      rollnumber: authData.rollnumber,
    });
    setIsDoctor(authData.role === "doctor");
    if (authData.role === "doctor") {
      setAppointmentsLoading(true);
    }
    setLoggedIn(true);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    setLoggedIn(false);
    setUserId(null);
    setCurrentUser(null);
    setMyAppointments([]);
    setExpiredActionError("");
    setExpiredActionBusy(null);
    expirySyncedIdsRef.current.clear();
    setLogoutCount((c) => c + 1);
    setIsDoctor(false);
    setAppointmentsLoading(false);
    setUsername("");
    setGender("");
    setContact("");
    setDob("");
    setRollnumber("");
    setPendingBooking(null);
    setShowLoginPage(false);
    setShowProfilePage(false);
    showToast("Logged out successfully!", "success");
  };

  const handleExpiredCompleted = async (aptId) => {
    setExpiredActionError("");
    try {
      setExpiredActionBusy({ id: aptId, action: "completed" });
      const token = localStorage.getItem("token");
      const res = await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}`,
        { status: "completed", expiredPromptDismissed: true },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setMyAppointments((prev) =>
        prev.map((a) => (a._id === aptId ? res.data : a))
      );
      setAppointments((prev) =>
        prev.map((a) => (a._id === aptId ? res.data : a))
      );
      setMyAppointmentsVersion((v) => v + 1);
      showToast("Appointment marked as completed!", "success");
      refreshAllAppointments();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to update appointment status";
      setExpiredActionError(msg);
      showToast(msg, "error");
    } finally {
      setExpiredActionBusy(null);
    }
  };

  const handleExpiredUnableToVisit = async (aptId) => {
    setExpiredActionError("");
    try {
      setExpiredActionBusy({ id: aptId, action: "unable" });
      const token = localStorage.getItem("token");
      const res = await axios.patch(
        `${BACKEND_URL}/appointments/${aptId}`,
        { status: "expired", expiredPromptDismissed: true },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setMyAppointments((prev) =>
        prev.map((a) => (a._id === aptId ? res.data : a))
      );
      setAppointments((prev) =>
        prev.map((a) => (a._id === aptId ? res.data : a))
      );
      setMyAppointmentsVersion((v) => v + 1);
      showToast(
        "Appointment kept as expired. We won't ask again for this appointment.",
        "success"
      );
      refreshAllAppointments();
    } catch (err) {
      const msg = err.response?.data?.message || "Failed to save response";
      setExpiredActionError(msg);
      showToast(msg, "error");
    } finally {
      setExpiredActionBusy(null);
    }
  };

  const openLoginPage = () => {
    setError("");
    setIsRegister(false);
    setPendingBooking(null);
    setShowProfilePage(false);
    setShowLoginPage(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openProfilePage = () => {
    if (!loggedIn) {
      openLoginPage();
      return;
    }
    setError("");
    setShowLoginPage(false);
    setShowProfilePage(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleRedirectToLogin = ({
    contact: prefillContact = "",
    message = "",
    pendingBooking: bookingSlot = null,
  } = {}) => {
    setIsRegister(false);
    setContact(prefillContact);
    setDob("");
    setError(message);
    setPendingBooking(bookingSlot);
    setShowLoginPage(true);
    if (message) {
      showToast(message, "error");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const clearPendingBooking = useCallback(() => {
    setPendingBooking(null);
  }, []);

  const goHome = () => {
    setShowLoginPage(false);
    setShowProfilePage(false);
    setError("");
    setPendingBooking(null);
  };

  return (
    <div className="nit-page" id="top">
      {toast && (
        <div className="nit-toast-container" role="status" aria-live="polite">
          <div className={`nit-toast ${toast.type}`}>
            <span>
              {toast.type === "success" ? "✅ " : "⚠️ "}
              {toast.message}
            </span>
            <button
              type="button"
              className="nit-toast-close"
              onClick={() => setToast(null)}
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <NitHeader
        lang={lang}
        onToggleLang={setLang}
        loggedIn={loggedIn}
        isDoctor={isDoctor}
        showProfile={showProfilePage}
        onLogout={handleLogout}
        onOpenProfile={openProfilePage}
        onGoHome={goHome}
      />

      {!loggedIn && showLoginPage ? (
        <main className="nit-main-section">
          <div className="nit-container">
            <div className="nit-login-page">
              <button
                type="button"
                className="btn btn-secondary nit-back-btn"
                onClick={goHome}
                disabled={authLoading}
              >
                ← Back to Health Centre
              </button>
              <div className="auth-box" id="portal-auth">
                <h2>{isRegister ? "Patient Registration" : "Health Centre Portal Login"}</h2>
                <p className="auth-subtitle">
                  {isRegister
                    ? "Register with your NIT KKR details to book dental OPD slots."
                    : "Students, staff, and doctors can sign in with contact number & DOB (DD/MM/YYYY)."}
                </p>

                {isRegister ? (
                  <>
                    <input
                      type="text"
                      placeholder="Patient Name / Username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      disabled={authLoading}
                    />
                    <select
                      aria-label="Gender"
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      disabled={authLoading}
                    >
                      <option value="">Select Gender</option>
                      {GENDER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Contact number"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      disabled={authLoading}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="DOB (DD/MM/YYYY)"
                      value={dob}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setDob((prev) => formatDobInput(nextVal, prev));
                      }}
                      disabled={authLoading}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Roll number (optional)"
                      value={rollnumber}
                      onChange={(e) => setRollnumber(e.target.value)}
                      disabled={authLoading}
                    />
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Contact number"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      disabled={authLoading}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="DOB (DD/MM/YYYY)"
                      value={dob}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setDob((prev) => formatDobInput(nextVal, prev));
                      }}
                      disabled={authLoading}
                    />
                  </>
                )}
                {error && (
                  <p className={error.includes("Registered") ? "success-msg" : "error-msg"}>
                    {error}
                  </p>
                )}
                {isRegister ? (
                  <div className="auth-buttons">
                    <button
                      className="btn btn-primary"
                      onClick={handleRegister}
                      disabled={authLoading}
                    >
                      {authLoading ? (
                        <>
                          <span className="nit-spinner" />
                          Registering...
                        </>
                      ) : (
                        "Register"
                      )}
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setError("");
                        setIsRegister(false);
                      }}
                      disabled={authLoading}
                    >
                      Back to Login
                    </button>
                  </div>
                ) : (
                  <div className="auth-buttons">
                    <button
                      className="btn btn-primary"
                      onClick={handleLogin}
                      disabled={authLoading}
                    >
                      {authLoading ? (
                        <>
                          <span className="nit-spinner" />
                          Logging in...
                        </>
                      ) : (
                        "Login"
                      )}
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setError("");
                        setIsRegister(true);
                      }}
                      disabled={authLoading}
                    >
                      Register
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      ) : loggedIn && showProfilePage ? (
        <main className="nit-main-section">
          <div className="nit-container">
            <div className="nit-portal-grid single-col">
              <Profile
                currentUser={currentUser}
                currentUserId={userId}
                appointments={appointments}
                myAppointmentsVersion={myAppointmentsVersion}
                doctorStatus={doctorStatus}
                expiredPromptAppointment={latestExpiredPrompt}
                expiredActionBusy={expiredActionBusy}
                expiredActionError={expiredActionError}
                onExpiredCompleted={handleExpiredCompleted}
                onExpiredUnableToVisit={handleExpiredUnableToVisit}
                onBack={goHome}
                onUserUpdated={setCurrentUser}
                onAppointmentUpdated={refreshAllAppointments}
                onNotify={showToast}
              />
            </div>
          </div>
        </main>
      ) : (
        <>
          {!isDoctor && (
            <DentalHeroSection
              lang={lang}
              loggedIn={loggedIn}
              onOpenLogin={openLoginPage}
            />
          )}

          <main className="nit-main-section">
            <div className="nit-container">
              {loggedIn && isDoctor ? (
                <div className="nit-portal-grid single-col">
                  <DoctorPanel
                    appointments={appointments}
                    doctorStatus={doctorStatus}
                    initialLoading={initialLoading || appointmentsLoading}
                    onDoctorStatusChange={setDoctorStatus}
                    onAppointmentAdded={fetchAppointments}
                    onNotify={showToast}
                  />
                </div>
              ) : (
                <div className="nit-portal-grid single-col">
                  <PatientPanel
                    key={logoutCount}
                    appointments={appointments}
                    doctorStatus={doctorStatus}
                    currentUserId={userId}
                    currentUser={currentUser}
                    loggedIn={loggedIn}
                    initialLoading={initialLoading}
                    pendingBooking={pendingBooking}
                    expiredPromptAppointment={latestExpiredPrompt}
                    expiredActionBusy={expiredActionBusy}
                    expiredActionError={expiredActionError}
                    onExpiredCompleted={handleExpiredCompleted}
                    onExpiredUnableToVisit={handleExpiredUnableToVisit}
                    onClearPendingBooking={clearPendingBooking}
                    onRedirectToLogin={handleRedirectToLogin}
                    onAppointmentAdded={refreshAllAppointments}
                    onAuthSuccess={handleAuthSuccess}
                    onUserUpdated={setCurrentUser}
                    onNotify={showToast}
                  />
                  <HealthCentreInfoCards />
                </div>
              )}
            </div>
          </main>
        </>
      )}

      <NitFooter />
    </div>
  );
}

export default App;
