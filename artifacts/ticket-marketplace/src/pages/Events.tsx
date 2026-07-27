import { useEffect } from "react";
import { useLocation } from "wouter";

/** Redirige les anciennes URLs /events vers les pages dédiées. */
export default function Events() {
  const [, navigate] = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const category = params.get("category");

    if (category === "Concert") navigate("/concerts");
    else if (category === "Festival") navigate("/festivals");
    else if (category === "Sports") navigate("/sports");
    else navigate("/decouvrir");
  }, [navigate]);

  return null;
}
