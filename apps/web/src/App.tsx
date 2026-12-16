import { Navigate, Route, Routes } from "react-router-dom";
import { homeFor, useMe } from "./auth";
import { Layout } from "./components/Layout";
import { Loading } from "./components/ui";
import type { Role } from "./types";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Ask } from "./pages/Ask";
import { AdminDashboard } from "./pages/admin/Dashboard";
import { AdminSchool } from "./pages/admin/School";
import { AdminPeople } from "./pages/admin/People";
import { TeacherGames } from "./pages/teacher/Games";
import { TeacherDocuments } from "./pages/teacher/Documents";
import { TeacherCopilot } from "./pages/teacher/Copilot";
import { TeacherQuestions } from "./pages/teacher/Questions";
import { TeacherAssignments } from "./pages/teacher/Assignments";
import { TeacherInsights } from "./pages/teacher/Insights";
import { TeacherQuality } from "./pages/teacher/Quality";
import { AdminTraces } from "./pages/admin/Traces";
import { StudentCoach } from "./pages/student/Coach";
import { StudentHome } from "./pages/student/Home";
import { StudentQuiz } from "./pages/student/Quiz";
import { StudentResult } from "./pages/student/Result";
import { StudentProgress } from "./pages/student/Progress";
import { ParentHome } from "./pages/parent/Home";
import { Privacy } from "./pages/Privacy";
import { AdminFeedback } from "./pages/admin/Feedback";
import { ConsentGate } from "./components/ConsentGate";

function Guard({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <div className="p-8"><Loading /></div>;
  if (!me) return <Navigate to="/login" replace />;
  if (!roles.includes(me.role)) return <Navigate to={homeFor(me.role)} replace />;
  // Nothing else until the current privacy notice is accepted (Phase 3.5); the API enforces the same.
  if (!me.privacyAccepted) return <ConsentGate />;
  return <Layout me={me}>{children}</Layout>;
}

function Home() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <div className="p-8"><Loading /></div>;
  return <Navigate to={me ? homeFor(me.role) : "/login"} replace />;
}

const A = (el: React.ReactNode) => <Guard roles={["ADMIN"]}>{el}</Guard>;
const T = (el: React.ReactNode) => <Guard roles={["TEACHER"]}>{el}</Guard>;
const S = (el: React.ReactNode) => <Guard roles={["STUDENT"]}>{el}</Guard>;
const P = (el: React.ReactNode) => <Guard roles={["PARENT"]}>{el}</Guard>;

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/ask" element={<Guard roles={["TEACHER", "STUDENT"]}><Ask /></Guard>} />

      <Route path="/admin" element={A(<AdminDashboard />)} />
      <Route path="/admin/school" element={A(<AdminSchool />)} />
      <Route path="/admin/people" element={A(<AdminPeople />)} />
      <Route path="/admin/traces" element={A(<AdminTraces />)} />
      <Route path="/admin/feedback" element={A(<AdminFeedback />)} />

      <Route path="/teacher/assignments" element={T(<TeacherAssignments />)} />
      <Route path="/teacher/games" element={T(<TeacherGames />)} />
      <Route path="/teacher/documents" element={T(<TeacherDocuments />)} />
      <Route path="/teacher/copilot" element={T(<TeacherCopilot />)} />
      <Route path="/teacher/questions" element={T(<TeacherQuestions />)} />
      <Route path="/teacher/insights" element={T(<TeacherInsights />)} />
      <Route path="/teacher/quality" element={T(<TeacherQuality />)} />

      <Route path="/student" element={S(<StudentHome />)} />
      <Route path="/student/quiz/:quizId" element={S(<StudentQuiz />)} />
      <Route path="/student/results/:attemptId" element={S(<StudentResult />)} />
      <Route path="/student/progress" element={S(<StudentProgress />)} />
      <Route path="/student/coach" element={S(<StudentCoach />)} />

      <Route path="/parent" element={P(<ParentHome />)} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
