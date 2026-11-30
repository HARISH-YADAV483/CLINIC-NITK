import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import io from "socket.io-client";
import "./App.css";
import PatientPanel, { DentalHeroSection } from "./PatientPanel";
import DoctorPanel from "./DoctorPanel";
import { NitHeader, NitFooter } from "./components/NitHeader";
import { BACKEND_URL } from "./config";

function HealthCentreInfoCards() {
  return (
    <section className="nit-info-grid" id="timings">
      <div className="nit-info-card">
        <h3> Dental Wing — Dr. Richa Passi</h3>
        <ul>
          <li>Consultant Dental Surgeon (BDS), Institute Health Centre</li>
          <li>Routine Oral Check-ups, Scaling &amp; Preventive Care</li>
          <li>Root Canal, Restorations &amp; Emergency Dental Relief</li>
          <li>30-minute dedicated appointment slots</li>
        </ul>
      </div>
      <div className="nit-info-card">
        <h3> Health Centre OPD Timings</h3>
        <ul>
          <li>Monday – Friday: 9:00 AM – 1:00 PM</li>
          <li>Saturday &amp; Sunday: Closed (No Bookings)</li>
          <li>24x7 Medical Emergency &amp; Ambulance Support</li>
          <li>Desk Helpline: +01744-233208</li>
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
  const [isDoctor, setIsDoctor] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [contact, setContact] = useState("");
  const [rollnumber, setRollnumber] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [userId, setUserId] = useState(null);
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [appointments, setAppointments] = useState([]);
  const [doctorStatus, setDoctorStatus] = useState("free");
  const socketRef = useRef(null);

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
  }, []);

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
    });

    socket.on("appointmentUpdated", (updated) => {
      setAppointments((prev) =>
        prev.map((a) => (a._id === updated._id ? updated : a))
      );
    });

    socket.on("appointmentRemoved", ({ id }) => {
      setAppointments((prev) => prev.filter((a) => a._id !== id));
    });

    socket.on("doctorStatusChanged", ({ status }) => {
      setDoctorStatus(status);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const fetchAppointments = useCallback(async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/appointments`);
      setAppointments(res.data);
    } catch (err) {
      console.error("Failed to fetch appointments", err);
    } finally {
      setInitialLoading(false);
    }
  }, []);

  const fetchDoctorStatus = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/auth/doctor-status`);
      setDoctorStatus(res.data.status);
    } catch (err) {
      console.error("Failed to fetch doctor status", err);
    }
  };

  const handleLogin = async () => {
    try {
      setError("");
      setAuthLoading(true);
      const res = await axios.post(`${BACKEND_URL}/auth/login`, {
        username,
        password,
      });
      localStorage.setItem("token", res.data.token);
      setUserId(res.data.userId);
      if (res.data.role === "doctor") {
        setIsDoctor(true);
      }
      setLoggedIn(true);
      setShowLoginPage(false);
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
      setAuthLoading(true);
      await axios.post(`${BACKEND_URL}/auth/register`, {
        username,
        password,
        contact: Number(contact),
        rollnumber: rollnumber ? Number(rollnumber) : undefined,
      });
      setIsRegister(false);
      setError("Registered! Please login.");
      showToast("Registered successfully! Please login.", "success");
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    setLoggedIn(false);
    setUserId(null);
    setIsDoctor(false);
    setUsername("");
    setPassword("");
    setShowLoginPage(false);
    showToast("Logged out successfully!", "success");
  };

  const openLoginPage = () => {
    setError("");
    setShowLoginPage(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goHome = () => {
    setShowLoginPage(false);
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
        onLogout={handleLogout}
        onOpenLogin={openLoginPage}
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
                    : "Students, staff, and doctors can sign in below."}
                </p>
                <input
                  type="text"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={authLoading}
                />
                <input
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={authLoading}
                />
                {isRegister && (
                  <>
                    <input
                      type="text"
                      placeholder="Contact number"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      disabled={authLoading}
                    />
                    <input
                      type="text"
                      placeholder="Roll number (optional)"
                      value={rollnumber}
                      onChange={(e) => setRollnumber(e.target.value)}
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
                      onClick={() => setIsRegister(false)}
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
                      onClick={() => setIsRegister(true)}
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
      ) : (
        <>
          {!isDoctor && <DentalHeroSection lang={lang} />}

          <main className="nit-main-section">
            <div className="nit-container">
              {loggedIn && isDoctor ? (
                <div className="nit-portal-grid single-col">
                  <DoctorPanel
                    appointments={appointments}
                    doctorStatus={doctorStatus}
                    onDoctorStatusChange={setDoctorStatus}
                    onAppointmentAdded={fetchAppointments}
                    onNotify={showToast}
                  />
                </div>
              ) : (
                <div className="nit-portal-grid single-col">
                  <PatientPanel
                    appointments={appointments}
                    doctorStatus={doctorStatus}
                    currentUserId={userId}
                    loggedIn={loggedIn}
                    initialLoading={initialLoading}
                    onAppointmentAdded={fetchAppointments}
                    onOpenLogin={openLoginPage}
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
