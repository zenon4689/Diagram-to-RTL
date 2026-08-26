import { createRoot } from "react-dom/client";
import RtlStudio from "../../app/rtl-studio";
import "../../app/globals.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Missing root element");
}

createRoot(root).render(<RtlStudio />);
