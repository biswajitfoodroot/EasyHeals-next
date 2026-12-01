import { MtProvider } from "@/components/medical-tourism/MtProvider";

import "./medicaltourism.css";

export default function MedicalTourismLayout({ children }: { children: React.ReactNode }) {
  return <MtProvider>{children}</MtProvider>;
}
