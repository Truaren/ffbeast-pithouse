import "./style.scss";

import { BasePanel } from "./BasePanel";
import { PedalsPanel } from "./PedalsPanel";
import { WheelPanel } from "./WheelPanel";

export const Dashboard = () => (
  <div className="moza_dashboard">
    <WheelPanel />
    <div className="right_column">
      <BasePanel />
      <PedalsPanel />
    </div>
  </div>
);
