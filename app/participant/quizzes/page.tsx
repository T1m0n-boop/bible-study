import { redirect } from "next/navigation";

// Old quiz-history URLs now return participants to their Bible-study dashboard.
export default function PreviousQuizHistoryRoute() {
  redirect("/participant/dashboard");
}
