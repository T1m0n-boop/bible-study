import { redirect } from "next/navigation";

export default function QuizListingRedirect() {
  redirect("/host/dashboard#leader-quizzes");
}
