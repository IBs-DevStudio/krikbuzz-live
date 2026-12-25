import { usePushNotifications } from "../hooks/usePushNotifications";
import "./PushToggle.css";

type PushToggleProps = {
  token: string | null;
  onLogin: () => void;
};

export function PushToggle({
  token,
  onLogin,
}: PushToggleProps) {
  const {
    supported,
    enabled,
    loading,
    message,
    error,
    enableNotifications,
    disableNotifications,
    testNotification,
  } = usePushNotifications(token);

  if (!supported) {
    return (
      <div className="push-settings">
        <p className="push-description">
          Push notifications are unavailable in this browser.
        </p>
      </div>
    );
  }

  return (
    <div className="push-settings">
      <div className="push-settings-row">
        <div className="push-settings-info">
          <div className="push-settings-title">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
              <path d="M10 21h4" />
            </svg>

            Wicket Alerts
          </div>

          <p className="push-description">
            Get notified whenever a wicket falls.
          </p>
        </div>

        {token ? (
          <button
            type="button"
            role="switch"
            aria-label="Wicket notifications"
            aria-checked={enabled}
            className={`push-switch ${
              enabled ? "push-switch-on" : ""
            }`}
            disabled={loading}
            onClick={() => {
              if (enabled) {
                void disableNotifications();
              } else {
                void enableNotifications();
              }
            }}
          >
            <span />
          </button>
        ) : (
          <button
            type="button"
            className="push-test-btn"
            onClick={onLogin}
          >
            Login
          </button>
        )}
      </div>

      {enabled && (
        <button
          type="button"
          className="push-test-btn"
          disabled={loading}
          onClick={() => void testNotification()}
        >
          🔊 Test Notification
        </button>
      )}

      {loading && (
        <p className="push-description" role="status">
          Please wait...
        </p>
      )}

      {message && (
        <p className="push-success" role="status">
          {message}
        </p>
      )}

      {error && (
        <p className="push-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}