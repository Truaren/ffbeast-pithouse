import "./style.scss";

import { Button } from "@components/ui";

export const ConnectionPage = ({ onSkip }: { onSkip: () => void }) => {
  return (
    <div className="connection_page">
      <div className="connection_container">
        <div className="connection_content">
          <div className="brand_section">
            <h1 className="brand_title">FFBeast Pit House</h1>
            <span className="brand_version">V{__APP_VERSION__}</span>
          </div>

          <div className="connection_card">
            <div className="status_indicator">
              <div className="status_dot"></div>
              <span className="status_text">Waiting for device</span>
            </div>

            <div className="connection_info">
              <h2 className="connection_title">Connect Your Wheel</h2>
              <p className="connection_description">
                The wheel is detected automatically as soon as it is ready
              </p>
            </div>

            <div className="connection_steps">
              <div className="step">
                <div className="step_number">1</div>
                <span>Power on your device</span>
              </div>
              <div className="step">
                <div className="step_number">2</div>
                <span>Connect via USB cable</span>
              </div>
              <div className="step">
                <div className="step_number">3</div>
                <span>Wait until calibration is finished</span>
              </div>
            </div>

            <Button variant="secondary" className="skip_btn" onClick={onSkip}>
              Continue without wheel
            </Button>
          </div>

          <div className="footer_info">
            <i className="icon fi fi-sr-info"></i>
            <span>The wheel appears on USB only after its calibration</span>
          </div>
        </div>
      </div>
    </div>
  );
};
