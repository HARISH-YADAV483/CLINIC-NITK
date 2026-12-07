import { useState } from "react";
import { formatDateKeyDisplay } from "../utils/doctorStatus";
import { groupAppointmentsByDateSections } from "../utils/appointmentDates";

function AppointmentDateSections({
  appointments = [],
  nowMs,
  renderAppointment,
  layout = "grid",
  emptyTodayText = "No appointments scheduled for today.",
  emptyTomorrowText = "No appointments scheduled for tomorrow.",
  emptyOtherDatesText = "No appointments scheduled for other dates.",
}) {
  const [activeSection, setActiveSection] = useState("all");
  const [selectedDate, setSelectedDate] = useState("");
  const [fallbackNowMs] = useState(() => Date.now());
  const effectiveNowMs = nowMs ?? fallbackNowMs;

  const {
    todayKey,
    todayLabel,
    tomorrowLabel,
    todayAppointments,
    tomorrowAppointments,
    otherDateAppointments,
    otherDateGroups,
    byDateMap,
  } = groupAppointmentsByDateSections(appointments, effectiveNowMs);

  const listClassName =
    layout === "list" ? "appointment-list" : "appointment-cards-grid";

  const selectedDateAppointments = selectedDate
    ? byDateMap.get(selectedDate) || []
    : [];
  const dateSectionCount = selectedDate
    ? selectedDateAppointments.length
    : otherDateAppointments.length;

  const showToday = activeSection === "all" || activeSection === "today";
  const showTomorrow = activeSection === "all" || activeSection === "tomorrow";
  const showDate = activeSection === "all" || activeSection === "date";

  return (
    <div className="apt-date-sections-root">
      <div
        className="profile-filter-tabs apt-date-filter-tabs"
        role="tablist"
        aria-label="Appointment date sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "all"}
          className={`profile-tab-btn${activeSection === "all" ? " active" : ""}`}
          onClick={() => setActiveSection("all")}
        >
          All ({appointments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "today"}
          className={`profile-tab-btn tab-today${
            activeSection === "today" ? " active" : ""
          }`}
          onClick={() => setActiveSection("today")}
        >
          Today ({todayAppointments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "tomorrow"}
          className={`profile-tab-btn tab-tomorrow${
            activeSection === "tomorrow" ? " active" : ""
          }`}
          onClick={() => setActiveSection("tomorrow")}
        >
          Tomorrow ({tomorrowAppointments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === "date"}
          className={`profile-tab-btn tab-date${
            activeSection === "date" ? " active" : ""
          }`}
          onClick={() => setActiveSection("date")}
        >
          By Date ({dateSectionCount})
        </button>
      </div>

      <div className="profile-sections-stack">
        {showToday && (
          <section className="apt-date-section" aria-label="Today's appointments">
            <div className="profile-section-heading apt-date-section-heading">
              <div className="apt-date-heading-main">
                <h3>Today</h3>
                <span className="apt-date-subtitle">{todayLabel}</span>
              </div>
              <span className="profile-count-pill">{todayAppointments.length}</span>
            </div>
            {todayAppointments.length === 0 ? (
              <p className="empty-msg">{emptyTodayText}</p>
            ) : (
              <div className={listClassName}>
                {todayAppointments.map((apt, idx) => renderAppointment(apt, idx))}
              </div>
            )}
          </section>
        )}

        {showTomorrow && (
          <section className="apt-date-section" aria-label="Tomorrow's appointments">
            <div className="profile-section-heading apt-date-section-heading">
              <div className="apt-date-heading-main">
                <h3>Tomorrow</h3>
                <span className="apt-date-subtitle">{tomorrowLabel}</span>
              </div>
              <span className="profile-count-pill">{tomorrowAppointments.length}</span>
            </div>
            {tomorrowAppointments.length === 0 ? (
              <p className="empty-msg">{emptyTomorrowText}</p>
            ) : (
              <div className={listClassName}>
                {tomorrowAppointments.map((apt, idx) => renderAppointment(apt, idx))}
              </div>
            )}
          </section>
        )}

        {showDate && (
          <section className="apt-date-section" aria-label="Appointments by date">
            <div className="profile-section-heading apt-date-section-heading apt-date-picker-heading">
              <div className="apt-date-heading-main">
                <h3>By Date</h3>
                <span className="profile-count-pill">{dateSectionCount}</span>
              </div>
              <div className="apt-date-filter-control">
                <label className="apt-date-filter-label">
                  <span>Select Date:</span>
                  <input
                    type="date"
                    min={todayKey}
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    aria-label="Filter appointments by date"
                  />
                </label>
                {selectedDate && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedDate("")}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {selectedDate ? (
              <div className="apt-date-subgroups">
                <div className="apt-date-subgroup">
                  <div className="apt-date-subgroup-header">
                    <h4>{formatDateKeyDisplay(selectedDate)}</h4>
                    <span className="profile-count-pill">
                      {selectedDateAppointments.length}
                    </span>
                  </div>
                  {selectedDateAppointments.length === 0 ? (
                    <p className="empty-msg">
                      No appointments scheduled for {formatDateKeyDisplay(selectedDate)}.
                    </p>
                  ) : (
                    <div className={listClassName}>
                      {selectedDateAppointments.map((apt, idx) =>
                        renderAppointment(apt, idx)
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : otherDateGroups.length === 0 ? (
              <p className="empty-msg">{emptyOtherDatesText}</p>
            ) : (
              <div className="apt-date-subgroups">
                {otherDateGroups.map((group) => (
                  <div key={group.dateKey} className="apt-date-subgroup">
                    <div className="apt-date-subgroup-header">
                      <h4>{group.label}</h4>
                      <span className="profile-count-pill">
                        {group.appointments.length}
                      </span>
                    </div>
                    <div className={listClassName}>
                      {group.appointments.map((apt, idx) =>
                        renderAppointment(apt, idx)
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default AppointmentDateSections;
