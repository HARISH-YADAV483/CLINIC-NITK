import React from "react";
import nitLogo from "../assets/logo.webp";

export function NitEmblem({ size = 64 }) {
  return (
    <img
      src={nitLogo}
      alt="NIT Kurukshetra Logo"
      width={size}
      height={size}
      className="nit-emblem-img"
    />
  );
}

export function NitHeader({
  lang = "en",
  onToggleLang,
  loggedIn = false,
  isDoctor = false,
  showProfile = false,
  onLogout,
  onOpenLogin,
  onOpenProfile,
  onGoHome,
}) {
  return (
    <header className="nit-header-wrapper">
      {/* Top Crimson Utility Bar */}
      <div className="nit-topbar">
        <div className="nit-container nit-topbar-inner">
          <div className="nit-topbar-left">
            <a href="mailto:registrar@nitkkr.ac.in" className="nit-topbar-item">
              <span className="nit-icon" aria-hidden="true">✉</span>
              <span>registrar@nitkkr.ac.in</span>
            </a>
            <a href="tel:94678-44800" className="nit-topbar-item">
              <span className="nit-icon" aria-hidden="true">📞</span>
              <span>+91 94678-44800</span>
            </a>
            <div className="nit-lang-switch" role="group" aria-label="Language toggle">
              <button
                type="button"
                className={`nit-lang-btn ${lang === "en" ? "active" : ""}`}
                onClick={() => onToggleLang && onToggleLang("en")}
              >
                English
              </button>
              <button
                type="button"
                className={`nit-lang-btn ${lang === "hi" ? "active" : ""}`}
                onClick={() => onToggleLang && onToggleLang("hi")}
              >
                हिन्दी
              </button>
            </div>
          </div>

          {/* <div className="nit-topbar-right" aria-label="Official Links">
            <a
              href="https://nitkkr.ac.in"
              target="_blank"
              rel="noreferrer"
              className="nit-social-sq"
              title="NIT Kurukshetra Official Website"
            >
              🌐
            </a>
            <a href="#dental-clinic" className="nit-social-sq" title="Dental Clinic" onClick={onGoHome}>
              🦷
            </a>
            <a href="#timings" className="nit-social-sq" title="OPD Timings" onClick={onGoHome}>
              🕒
            </a>
            <a href="#appointments-section" className="nit-social-sq" title="Appointments" onClick={onGoHome}>
              📋
            </a>
          </div> */}
        </div>
      </div>

      {/* Main Institutional Brand Header */}
      <div className="nit-brandbar">
        <div className="nit-container nit-brandbar-inner">
          <div
            className="nit-brand-left"
            onClick={onGoHome}
            style={{ cursor: onGoHome ? "pointer" : "default" }}
          >
            <NitEmblem size={66} />
            <div className="nit-brand-titles">
              <div className="nit-hindi-title">राष्ट्रीय प्रौद्योगिकी संस्थान कुरुक्षेत्र</div>
              <div className="nit-hindi-sub">राष्ट्रीय महत्व का संस्थान • स्वास्थ्य केंद्र</div>
              <h1 className="nit-eng-title">National Institute of Technology Kurukshetra</h1>
              <div className="nit-dept-badge">
                {lang === "hi"
                  ? "संस्थान स्वास्थ्य केंद्र — दंत चिकित्सा एवं ओपीडी पोर्टल"
                  : "Institute Health Centre — Dental Clinic & OPD Appointment Portal"}
              </div>
            </div>
          </div>

          <div className="nit-brand-right">
            <div className="nit-location-text">
              <div className="nit-loc-title">National Institute of Technology</div>
              <div className="nit-loc-sub">Kurukshetra-136119, Haryana</div>
            </div>
            <div className="nit-location-pin" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="#111827">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Official Navigation Bar */}
      <nav className="nit-navbar" aria-label="Main Navigation">
        <div className="nit-container nit-navbar-inner">
          {/* <ul className="nit-nav-links">
            <li>
              <a href="#top" onClick={onGoHome}>
                {lang === "hi" ? "मुख्य पृष्ठ" : "Health Centre"} <span className="caret">▾</span>
              </a>
            </li>
            <li>
              <a href="#dental-clinic" onClick={onGoHome}>
                {lang === "hi" ? "दंत चिकित्सा" : "Dental Clinic"} <span className="caret">▾</span>
              </a>
            </li>
            <li>
              <a href="#appointments-section" onClick={onGoHome}>
                {lang === "hi" ? "अपॉइंटमेंट" : "Appointments"} <span className="caret">▾</span>
              </a>
            </li>
            <li>
              <a href="#timings" onClick={onGoHome}>
                {lang === "hi" ? "समय और सेवाएं" : "OPD Timings & Facilities"} <span className="caret">▾</span>
              </a>
            </li>
            <li>
              <a href="#guidelines" onClick={onGoHome}>
                {lang === "hi" ? "दिशानिर्देश" : "Patient Guidelines"}
              </a>
            </li>
          </ul> */}

          <div className="nit-nav-actions">
            {loggedIn ? (
              <div className="nit-nav-user">
                <span className="nit-role-pill">
                  {isDoctor ? " Doctor Portal" : " Patient Portal"}
                </span>
                
                <button type="button" className="nit-nav-btn" onClick={onLogout}>
                  Logout
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="nit-nav-btn"
                onClick={onOpenLogin}
              >
                Login
              </button>
            )}
          </div>
          {showProfile ? (
                  <button
                    type="button"
                    className="nit-nav-btn nit-nav-btn-outline"
                    onClick={onGoHome}
                  >
                     HOME
                  </button>
                ) : (
                  <button
                    type="button"
                    className="nit-nav-btn nit-nav-btn-outline"
                    onClick={onOpenProfile}
                  >
                     Profile
                  </button>
                )}
        </div>
      </nav>
    </header>
  );
}

export function NitFooter() {
  return (
    <footer className="nit-footer">
      <div className="nit-container nit-footer-inner">
        <div>
          <strong>Institute Health Centre, NIT Kurukshetra</strong> — Kurukshetra-136119, Haryana
        </div>
        <div className="nit-footer-links">
          {/* <span>Dental OPD: Dr. Richa Passi</span> */}
          <span>•</span>
          <span>Helpline: +91 94678-44800</span>
          <span>•</span>
          <span>registrar@nitkkr.ac.in</span>
        </div>
      </div>
    </footer>
  );
}
