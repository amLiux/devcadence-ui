import Image from "next/image";
import {
  ArrowRightLeft,
  Code2,
  Database,
  GitBranch,
  GitFork,
  LogIn,
  LogOut,
  Mail,
  Repeat,
  Settings,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";

export const iconMap: Record<string, React.ReactNode> = {
  Trigger: <Zap className="h-3 w-3 text-yellow-500" />,
  Action: <Settings className="h-3 w-3 text-blue-500" />,
  GitHub: <GitBranch className="h-3 w-3 text-foreground" />,
  Conditional: <GitFork className="h-3 w-3 text-orange-500" />,
  PostgreSQL: <Database className="h-3 w-3 text-blue-600" />,
  AI: <Sparkles className="h-3 w-3 text-purple-500" />,
  "Call Workflow": <ArrowRightLeft className="h-3 w-3 text-emerald-500" />,
  Input: <LogIn className="h-3 w-3 text-cyan-500" />,
  Return: <LogOut className="h-3 w-3 text-amber-500" />,
  SMTP: <Mail className="h-3 w-3 text-red-500" />,
  Slack: <Image src="/slack.png" alt="Slack" width={12} height={12} className="object-contain" />,
  Security: <Shield className="h-3 w-3 text-emerald-500" />,
  "Scan Dependencies": <Shield className="h-3 w-3 text-emerald-500" />,
  "For Each": <Repeat className="h-3 w-3 text-emerald-500" />,
  "Run JavaScript": <Code2 className="h-3 w-3 text-emerald-500" />,
  Discord: <Image src="/discord.png" alt="Discord" width={12} height={12} className="object-contain" />,
  "Send Discord Message": (
    <Image src="/discord.png" alt="Discord" width={12} height={12} className="object-contain" />
  ),
  "Read Discord Messages": (
    <Image src="/discord.png" alt="Discord" width={12} height={12} className="object-contain" />
  ),
  "Send Direct Message": (
    <Image src="/discord.png" alt="Discord" width={12} height={12} className="object-contain" />
  ),
  "Watch Emails": (
    <Image src="/gmail.png" alt="Gmail" width={12} height={12} className="object-contain" />
  ),
  "Send Gmail": (
    <Image src="/gmail.png" alt="Gmail" width={12} height={12} className="object-contain" />
  ),
  "Search Emails": (
    <Image src="/gmail.png" alt="Gmail" width={12} height={12} className="object-contain" />
  ),
  "Reply to Email": (
    <Image src="/gmail.png" alt="Gmail" width={12} height={12} className="object-contain" />
  ),
  "New Calendar Event": (
    <Image src="/google-calendar.png" alt="Google Calendar" width={12} height={12} className="object-contain" />
  ),
  "List Events": (
    <Image src="/google-calendar.png" alt="Google Calendar" width={12} height={12} className="object-contain" />
  ),
  "Create Event": (
    <Image src="/google-calendar.png" alt="Google Calendar" width={12} height={12} className="object-contain" />
  ),
  "Upload File": (
    <Image src="/google-drive.png" alt="Google Drive" width={12} height={12} className="object-contain" />
  ),
  "List Files": (
    <Image src="/google-drive.png" alt="Google Drive" width={12} height={12} className="object-contain" />
  ),
  "Read Rows": (
    <Image src="/google-sheets.png" alt="Google Sheets" width={12} height={12} className="object-contain" />
  ),
  "Append Rows": (
    <Image src="/google-sheets.png" alt="Google Sheets" width={12} height={12} className="object-contain" />
  ),
  "Create Document": (
    <Image src="/google-docs.png" alt="Google Docs" width={12} height={12} className="object-contain" />
  ),
  "Read Document": (
    <Image src="/google-docs.png" alt="Google Docs" width={12} height={12} className="object-contain" />
  ),
  "Append Text": (
    <Image src="/google-docs.png" alt="Google Docs" width={12} height={12} className="object-contain" />
  ),
};
