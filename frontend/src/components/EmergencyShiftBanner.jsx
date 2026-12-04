import { formatShiftDuration } from "../utils/emergencySchedule";

const formatShortTime = (dateStr) =>
  new Date(dateStr).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * Renders an inline emergency shift note inside an appointment card.
 */
export function EmergencyShiftNote({ appointment, prefix = "Shifted" }) {
  if (!appointment?.emergencyAffected) return null;

  const origRange = `${formatShortTime(
    appointment.originalAppointmentStart
  )} – ${formatShortTime(appointment.originalAppointmentEnd)}`;

  return (
    <div className="emergency-apt-note">
      {appointment.emergencyShiftMs > 0
        ? `${prefix} +${formatShiftDuration(
            appointment.emergencyShiftMs
          )} due to emergency (was ${origRange})`
        : `Paused due to emergency (was ${origRange})`}
    </div>
  );
}

/**
 * Renders an emergency shift notification banner for an affected appointment.
 */
function EmergencyShiftBanner({ appointment }) {
  if (!appointment?.emergencyAffected) return null;

  const shiftText = formatShiftDuration(appointment.emergencyShiftMs);
  const origRange = `${formatShortTime(
    appointment.originalAppointmentStart
  )} – ${formatShortTime(appointment.originalAppointmentEnd)}`;
  const newRange = `${formatShortTime(appointment.appointmentStart)} – ${formatShortTime(
    appointment.appointmentEnd
  )}`;

  return (
    <div className="emergency-shift-banner" role="alert" aria-live="polite">
      <div className="emergency-shift-icon" aria-hidden="true">
        🚨
      </div>
      <div className="emergency-shift-content">
        <strong>Emergency Schedule Update:</strong>{" "}
        {appointment.isEmergencyPausedNow ? (
          appointment.emergencyShiftMs > 0 ? (
            <>
              Because of an ongoing emergency, your appointment has shifted by{" "}
              <strong>{shiftText}</strong> (now <strong>{newRange}</strong>; originally{" "}
              {origRange}).{" "}
              <span className="emergency-dynamic-tag">
                Updates dynamically every 2 minutes.
              </span>
            </>
          ) : (
            <>
              Because of an ongoing emergency, your appointment is paused at{" "}
              <strong>{newRange}</strong> (originally {origRange}).{" "}
              <span className="emergency-dynamic-tag">
                Updates dynamically every 2 minutes.
              </span>
            </>
          )
        ) : appointment.emergencyShiftMs > 0 ? (
          <>
            Because of an emergency, your appointment has shifted by{" "}
            <strong>{shiftText}</strong> (updated time: <strong>{newRange}</strong>;
            originally {origRange}).
          </>
        ) : (
          <>
            Because of an emergency, your appointment time was updated to{" "}
            <strong>{newRange}</strong> (originally {origRange}).
          </>
        )}
      </div>
    </div>
  );
}

export default EmergencyShiftBanner;
