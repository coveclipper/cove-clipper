import "./clipper.css";
import { ClipperTab } from "./ClipperTab";
import { ClipperSettings } from "./settings/ClipperSettings";
import { ClipperPlayerBridge } from "./player/PlayerBridgeSlot";

// Component keys must match ClipperIds.*Component in the backend.
export default {
  components: { ClipperTab, ClipperPlayerBridge, ClipperSettings },
  actionHandlers: {},
};
