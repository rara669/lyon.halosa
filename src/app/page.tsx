import Image from "next/image";
import { Suspense } from "react";
import { Meteo } from "./widgets/meteo";
import { Tcl } from "./widgets/tcl";
import { Activities } from "./widgets/activities";

export default function Home() {
  return (
    <div>
      <h1>Lyon Dashboard</h1>
      <div>
        <Suspense fallback={<div>Loading...</div>}>
          <Meteo />
        </Suspense>
      </div>
      <div>
        <Tcl />
      </div>
      <div>
        <Activities />
      </div>
    </div>
  );
} 