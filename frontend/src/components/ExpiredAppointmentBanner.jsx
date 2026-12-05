const formatShortTime = (dateStr) =>
  new Date(dateStr).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });

const formatAppointmentDate = (dateStr) =>
  new Date(dateStr).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function ExpiredAppointmentBanner({
  appointment,
  busyAction = null,
  error = "",
  onCompleted,
  onUnableToVisit,
}) {
  if (!appointment) return null;

  const isBusy = Boolean(busyAction);
  const dateLabel = formatAppointmentDate(appointment.appointmentStart);
  const timeRange = `${formatShortTime(appointment.appointmentStart)} – ${formatShortTime(
    appointment.appointmentEnd
  )}`;

  return (
    <div className="expired-prompt-banner" role="alert" aria-live="polite">
      <div className="expired-prompt-body">
        <div className="expired-prompt-icon" aria-hidden="true">
          ⏰
        </div>
        <div className="expired-prompt-text">
          <strong>Appointment Expired:</strong> Your appointment on{" "}
          <strong>{dateLabel}</strong> ({timeRange}) has expired. Did you complete this
          visit, or were you unable to visit?
          {error && <p className="error-msg expired-prompt-error">{error}</p>}
        </div>
      </div>
      <div className="expired-prompt-actions">
        <button
          type="button"
          className="btn btn-success btn-sm"
          disabled={isBusy}
          onClick={() => onCompleted && onCompleted(appointment._id)}
        >
          {busyAction === "completed" ? (
            <>
              <span className="nit-spinner" />
              Updating...
            </>
          ) : (
            "Completed"
          )}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={isBusy}
          onClick={() => onUnableToVisit && onUnableToVisit(appointment._id)}
        >
          {busyAction === "unable" ? (
            <>
              <span className="nit-spinner dark" />
              Saving...
            </>
          ) : (
            "Unable to Visit (Keep Expired)"
          )}
        </button>
      </div>
    </div>
  );
}

export default ExpiredAppointmentBanner;
