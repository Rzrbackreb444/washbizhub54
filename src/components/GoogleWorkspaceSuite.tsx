import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Briefcase,
  Calendar,
  Check,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Video,
} from 'lucide-react';
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  getWorkspaceAccessToken,
  googleWorkspaceSignIn,
  initWorkspaceAuth,
  logoutWorkspaceAuth,
} from '../lib/workspaceAuth';
import {
  appendCustomQuestionToForm,
  appendDealSnapshotToSpreadsheet,
  appendMemoSummarySlide,
  createDealCalendarEvent,
  createDealDriveFolder,
  createDealProFormaSpreadsheet,
  createInvestmentBovPresentation,
  createMeetSpace,
  createSellerDiligenceForm,
  deleteCalendarEvent,
  fetchSpreadsheetSummary,
  getFormSummary,
  getPresentationSummary,
  listRecentWorkspaceFiles,
  listUpcomingCalendarEvents,
  moveFileToDriveFolder,
  queryCalendarFreeBusy,
  updateMeetSpaceAccess,
  type CalendarBusySlot,
  type CalendarEventSummary,
  type DeckAudience,
  type DriveWorkspaceFile,
  type DriveWorkspaceFolder,
  type FormSummary,
  type MeetSpaceSummary,
  type SlideDeckSummary,
  type SpreadsheetSummary,
  type WorkspaceDealSnapshot,
} from '../services/googleWorkspaceApi';
import WorkspaceConfirmModal, {
  type WorkspaceConfirmPayload,
} from './WorkspaceConfirmModal';

export type WorkspaceToolTab = 'sheets' | 'slides' | 'forms' | 'calendar' | 'meet' | 'drive';

const WORKSPACE_TABS: Array<{
  id: WorkspaceToolTab;
  label: string;
  shortLabel: string;
  icon: typeof FileSpreadsheet;
}> = [
  { id: 'sheets', label: 'Google Sheets', shortLabel: 'Sheets', icon: FileSpreadsheet },
  { id: 'slides', label: 'Google Slides', shortLabel: 'Slides', icon: Presentation },
  { id: 'forms', label: 'Google Forms', shortLabel: 'Forms', icon: ClipboardList },
  { id: 'calendar', label: 'Google Calendar', shortLabel: 'Calendar', icon: Calendar },
  { id: 'meet', label: 'Google Meet', shortLabel: 'Meet', icon: Video },
  { id: 'drive', label: 'Google Drive', shortLabel: 'Drive', icon: FolderOpen },
];

const MIME_SPREADSHEET = 'application/vnd.google-apps.spreadsheet';
const MIME_PRESENTATION = 'application/vnd.google-apps.presentation';
const MIME_FORM = 'application/vnd.google-apps.form';
const MIME_FOLDER = 'application/vnd.google-apps.folder';

const CONSULTING_PRESETS: Array<{
  id: string;
  label: string;
  durationMin: number;
  withMeet: boolean;
  titlePrefix: string;
}> = [
  {
    id: 'consulting',
    label: '1:1 Consulting Call (45m · Meet)',
    durationMin: 45,
    withMeet: true,
    titlePrefix: 'Laundromat Acquisition Consulting Call',
  },
  {
    id: 'sba_bank',
    label: 'SBA Bank / Lender Review (30m · Meet)',
    durationMin: 30,
    withMeet: true,
    titlePrefix: 'SBA 7(a) Lender Credit Review',
  },
  {
    id: 'investor',
    label: 'Investor Equity Pitch (45m · Meet)',
    durationMin: 45,
    withMeet: true,
    titlePrefix: 'Investor Equity & Pro Forma Presentation',
  },
  {
    id: 'walkthrough',
    label: 'On-Site Store Walkthrough (60m)',
    durationMin: 60,
    withMeet: false,
    titlePrefix: 'On-Site Store & Machine Walkthrough',
  },
];

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtDateTimeLocal(iso: string): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function defaultTomorrowDate(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function GoogleWorkspaceSuite({
  initialTab = 'sheets',
}: {
  initialTab?: WorkspaceToolTab;
}) {
  const {
    syncedLocation,
    simProInput,
    simProOutput,
    pricing,
    censusDemographics,
  } = useActiveDeal();

  const [activeTab, setActiveTab] = useState<WorkspaceToolTab>(initialTab);
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getWorkspaceAccessToken());
  const [token, setToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [workspaceUser, setWorkspaceUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<WorkspaceConfirmPayload | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Sheets state
  const [recentSheets, setRecentSheets] = useState<DriveWorkspaceFile[]>([]);
  const [sheetIdInput, setSheetIdInput] = useState('');
  const [activeSheet, setActiveSheet] = useState<SpreadsheetSummary | null>(null);

  // Slides state
  const [recentDecks, setRecentDecks] = useState<DriveWorkspaceFile[]>([]);
  const [deckIdInput, setDeckIdInput] = useState('');
  const [activeDeck, setActiveDeck] = useState<SlideDeckSummary | null>(null);
  const [deckAudience, setDeckAudience] = useState<DeckAudience>('bank_sba');

  // Forms state
  const [recentForms, setRecentForms] = useState<DriveWorkspaceFile[]>([]);
  const [formIdInput, setFormIdInput] = useState('');
  const [activeForm, setActiveForm] = useState<FormSummary | null>(null);
  const [customFormQuestion, setCustomFormQuestion] = useState('');

  // Calendar state
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [eventSummary, setEventSummary] = useState<string>(
    `Laundromat Acquisition Consulting Call — ${syncedLocation?.address || simProInput.propertyLabel || 'Subject Store'}`
  );
  const [eventDate, setEventDate] = useState<string>(defaultTomorrowDate);
  const [eventTime, setEventTime] = useState<string>('10:00');
  const [eventDurationMin, setEventDurationMin] = useState<number>(45);
  const [eventAttendee, setEventAttendee] = useState<string>('');
  const [attachMeetLink, setAttachMeetLink] = useState<boolean>(true);
  const [busySlots, setBusySlots] = useState<CalendarBusySlot[] | null>(null);

  // Meet state
  const [meetAccessType, setMeetAccessType] = useState<'TRUSTED' | 'OPEN'>('TRUSTED');
  const [activeMeetSpace, setActiveMeetSpace] = useState<MeetSpaceSummary | null>(null);

  // Drive Deal Room state
  const [activeDriveFolder, setActiveDriveFolder] = useState<DriveWorkspaceFolder | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveWorkspaceFile[]>([]);

  useEffect(() => {
    const unsub = initWorkspaceAuth(
      (u, accessToken) => {
        setWorkspaceUser(u);
        setToken(accessToken);
        setNeedsAuth(false);
      },
      () => {
        setToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsub();
  }, []);

  const dealSnapshot: WorkspaceDealSnapshot = useMemo(
    () => ({
      propertyLabel:
        simProInput.propertyLabel || syncedLocation?.address || 'Subject Laundromat Deal',
      address: syncedLocation?.address || simProInput.propertyLabel || 'Address not yet scanned',
      cleanbiGrade: syncedLocation?.grade || 'B',
      cleanbiScore: syncedLocation?.score ?? 82,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: simProInput.monthlyGrossRevenue * 12,
      monthlyRent: simProInput.monthlyRent,
      annualSde: simProOutput.annualSde,
      annualEbitda: simProOutput.annualEbitda,
      dscr: simProOutput.activeDscr,
      targetOfferPrice: pricing.targetNegotiationPrice,
      maxSbaOfferPrice: pricing.maxSbaBankableOffer,
      adjustedMultiple: pricing.adjustedMultiple,
      cashToClose: simProOutput.capitalStack.totalCashToClose,
      yearOneNetCashFlow: simProOutput.scenarios.asIs.year1NetCashFlow,
      renterDensityPct:
        censusDemographics?.renterOccupiedPct ?? syncedLocation?.renterDensityPercent ?? null,
      medianIncome:
        censusDemographics?.medianHouseholdIncome ??
        syncedLocation?.medianHouseholdIncome ??
        null,
      competitors15Mi: syncedLocation?.competitorsWithin1_5Miles ?? null,
    }),
    [simProInput, simProOutput, syncedLocation, pricing, censusDemographics]
  );

  function copyText(key: string, value: string) {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    });
  }

  function handleWorkspaceError(err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status === 401 || status === 403) {
      setErrorMsg(
        'Your Google Workspace session expired or is missing permission. Sign in with Google again to refresh your access token.'
      );
      setNeedsAuth(true);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : 'Google Workspace request failed.');
  }

  async function ensureToken(): Promise<string | null> {
    const active = token || getWorkspaceAccessToken();
    if (!active) {
      setNeedsAuth(true);
      return null;
    }
    return active;
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsLoggingIn(true);
    try {
      const res = await googleWorkspaceSignIn();
      setWorkspaceUser(res.user);
      setToken(res.accessToken);
      setNeedsAuth(false);
      setStatusMsg(
        `Connected Google Workspace as ${res.user.email || 'Google user'}. Sheets, Slides, Forms, Calendar, and Meet are ready.`
      );
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleDisconnectWorkspace() {
    await logoutWorkspaceAuth();
    setToken(null);
    setWorkspaceUser(null);
    setNeedsAuth(true);
    setStatusMsg(null);
  }

  function requestConfirmation(payload: WorkspaceConfirmPayload) {
    setErrorMsg(null);
    setPendingConfirm({
      ...payload,
      onConfirm: async () => {
        setConfirmBusy(true);
        setErrorMsg(null);
        try {
          await payload.onConfirm();
          setPendingConfirm(null);
        } catch (err) {
          setPendingConfirm(null);
          handleWorkspaceError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // ---- SHEETS HANDLERS ----
  async function handleBrowseRecentSheets() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('browse-sheets');
    setErrorMsg(null);
    try {
      const files = await listRecentWorkspaceFiles(tok, MIME_SPREADSHEET);
      setRecentSheets(files);
      if (files.length === 0) {
        setStatusMsg('No existing Google Sheets found in Drive — create a new Pro Forma sheet below.');
      }
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectSheet(spreadsheetId: string, tabName?: string) {
    const tok = await ensureToken();
    if (!tok || !spreadsheetId.trim()) return;
    setBusyAction('load-sheet');
    setErrorMsg(null);
    try {
      const summary = await fetchSpreadsheetSummary(tok, spreadsheetId, tabName);
      setActiveSheet(summary);
      setSheetIdInput(summary.spreadsheetId);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateProFormaSheet() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('create-sheet');
    setErrorMsg(null);
    try {
      const summary = await createDealProFormaSpreadsheet(tok, dealSnapshot);
      if (activeDriveFolder) {
        await moveFileToDriveFolder(tok, summary.spreadsheetId, activeDriveFolder.id);
      }
      setActiveSheet(summary);
      setSheetIdInput(summary.spreadsheetId);
      setStatusMsg(
        `Created Google Sheet "${summary.title}"${activeDriveFolder ? ` inside "${activeDriveFolder.name}"` : ''}.`
      );
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptAppendSheetRow() {
    if (!activeSheet || !activeSheet.activeSheetTitle) return;
    requestConfirmation({
      title: 'Append Deal Row to Google Sheet?',
      actionLabel: 'Append Row',
      targetDescription: `Update "${activeSheet.title}" by appending a snapshot row into tab "${activeSheet.activeSheetTitle}".`,
      affectedDetails: [
        `Property: ${dealSnapshot.propertyLabel}`,
        `Asking: ${fmtUsd(dealSnapshot.askingPrice)} · Target Offer: ${fmtUsd(dealSnapshot.targetOfferPrice)}`,
        `SBA DSCR: ${dealSnapshot.dscr.toFixed(2)}x · Annual SDE: ${fmtUsd(dealSnapshot.annualSde)}`,
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const res = await appendDealSnapshotToSpreadsheet(
          tok,
          activeSheet.spreadsheetId,
          activeSheet.activeSheetTitle,
          dealSnapshot
        );
        const refreshed = await fetchSpreadsheetSummary(
          tok,
          activeSheet.spreadsheetId,
          activeSheet.activeSheetTitle
        );
        setActiveSheet(refreshed);
        setStatusMsg(`Appended Active Deal snapshot row to ${res.updatedRange}.`);
      },
    });
  }

  // ---- SLIDES HANDLERS ----
  async function handleBrowseRecentDecks() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('browse-decks');
    setErrorMsg(null);
    try {
      const files = await listRecentWorkspaceFiles(tok, MIME_PRESENTATION);
      setRecentDecks(files);
      if (files.length === 0) {
        setStatusMsg('No existing Google Slides presentations found — generate a new 4-slide Deal Brief below.');
      }
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectDeck(presentationId: string) {
    const tok = await ensureToken();
    if (!tok || !presentationId.trim()) return;
    setBusyAction('load-deck');
    setErrorMsg(null);
    try {
      const summary = await getPresentationSummary(tok, presentationId);
      setActiveDeck(summary);
      setDeckIdInput(summary.presentationId);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateSlidesDeck() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('create-deck');
    setErrorMsg(null);
    try {
      const summary = await createInvestmentBovPresentation(tok, dealSnapshot, deckAudience);
      if (activeDriveFolder) {
        await moveFileToDriveFolder(tok, summary.presentationId, activeDriveFolder.id);
      }
      setActiveDeck(summary);
      setDeckIdInput(summary.presentationId);
      setStatusMsg(
        `Generated 4-slide Google Slides deck "${summary.title}"${activeDriveFolder ? ` inside "${activeDriveFolder.name}"` : ''}.`
      );
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptAppendSlide() {
    if (!activeDeck) return;
    requestConfirmation({
      title: 'Add Snapshot Slide to Presentation?',
      actionLabel: 'Add Slide',
      targetDescription: `Modify presentation "${activeDeck.title}" by appending a new summary slide for the active deal.`,
      affectedDetails: [
        `Target Presentation ID: ${activeDeck.presentationId}`,
        `Current Slides: ${activeDeck.slideCount} -> ${activeDeck.slideCount + 1}`,
        `Synced Metrics: CLEANBI™ ${dealSnapshot.cleanbiGrade}, Ask ${fmtUsd(dealSnapshot.askingPrice)}, DSCR ${dealSnapshot.dscr.toFixed(2)}x`,
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const updated = await appendMemoSummarySlide(tok, activeDeck.presentationId, dealSnapshot);
        setActiveDeck(updated);
        setStatusMsg(`Added deal snapshot slide to "${updated.title}" (${updated.slideCount} slides total).`);
      },
    });
  }

  // ---- FORMS HANDLERS ----
  async function handleBrowseRecentForms() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('browse-forms');
    setErrorMsg(null);
    try {
      const files = await listRecentWorkspaceFiles(tok, MIME_FORM);
      setRecentForms(files);
      if (files.length === 0) {
        setStatusMsg('No existing Google Forms found — create a Seller Diligence Intake form below.');
      }
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInspectForm(formId: string) {
    const tok = await ensureToken();
    if (!tok || !formId.trim()) return;
    setBusyAction('load-form');
    setErrorMsg(null);
    try {
      const summary = await getFormSummary(tok, formId);
      setActiveForm(summary);
      setFormIdInput(summary.formId);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateSellerForm() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('create-form');
    setErrorMsg(null);
    try {
      const summary = await createSellerDiligenceForm(tok, dealSnapshot.propertyLabel);
      if (activeDriveFolder) {
        await moveFileToDriveFolder(tok, summary.formId, activeDriveFolder.id);
      }
      setActiveForm(summary);
      setFormIdInput(summary.formId);
      setStatusMsg(
        `Created Seller Diligence Form "${summary.title}"${activeDriveFolder ? ` inside "${activeDriveFolder.name}"` : ''}.`
      );
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptAddFormQuestion() {
    if (!activeForm || !customFormQuestion.trim()) return;
    const questionText = customFormQuestion.trim();
    requestConfirmation({
      title: 'Add Question to Google Form?',
      actionLabel: 'Update Form',
      targetDescription: `Modify Google Form "${activeForm.title}" by adding a new diligence question.`,
      affectedDetails: [
        `Question: "${questionText}"`,
        `Form ID: ${activeForm.formId}`,
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const updated = await appendCustomQuestionToForm(
          tok,
          activeForm.formId,
          questionText,
          activeForm.questions.length
        );
        setActiveForm(updated);
        setCustomFormQuestion('');
        setStatusMsg(`Added question "${questionText}" to "${updated.title}".`);
      },
    });
  }

  // ---- CALENDAR & MEET HANDLERS ----
  async function handleLoadEvents() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('load-events');
    setErrorMsg(null);
    try {
      const list = await listUpcomingCalendarEvents(tok);
      setEvents(list);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCheckDayAvailability() {
    const tok = await ensureToken();
    if (!tok) return;
    const dayStart = new Date(`${eventDate}T00:00:00`);
    if (Number.isNaN(dayStart.getTime())) {
      setErrorMsg('Choose a valid date first to check calendar availability.');
      return;
    }
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    setBusyAction('freebusy');
    setErrorMsg(null);
    try {
      const slots = await queryCalendarFreeBusy(tok, dayStart.toISOString(), dayEnd.toISOString());
      setBusySlots(slots);
      setStatusMsg(
        slots.length === 0
          ? `${eventDate} is completely open on your primary calendar.`
          : `Found ${slots.length} booked block(s) on ${eventDate}.`
      );
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptScheduleEvent() {
    const cleanSummary = eventSummary.trim() || `Store Tour — ${dealSnapshot.propertyLabel}`;
    const startDt = new Date(`${eventDate}T${eventTime}:00`);
    if (Number.isNaN(startDt.getTime())) {
      setErrorMsg('Enter a valid date and time for the calendar event.');
      return;
    }
    const endDt = new Date(startDt.getTime() + Math.max(15, eventDurationMin) * 60_000);

    requestConfirmation({
      title: 'Schedule Event on Primary Google Calendar?',
      actionLabel: 'Create Calendar Event',
      targetDescription: `Add "${cleanSummary}" to your primary Google Calendar${
        eventAttendee.trim() ? ` and invite ${eventAttendee.trim()}` : ''
      }.`,
      affectedDetails: [
        `When: ${startDt.toLocaleString()} (${eventDurationMin} mins)`,
        `Location: ${dealSnapshot.address}`,
        attachMeetLink
          ? 'Google Meet video link will be attached automatically'
          : 'No Google Meet link requested',
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const created = await createDealCalendarEvent(tok, {
          summary: cleanSummary,
          location: dealSnapshot.address,
          description: [
            `WashBizHub Underwriting Session`,
            `Property: ${dealSnapshot.propertyLabel}`,
            `CLEANBI™ Grade: ${dealSnapshot.cleanbiGrade} (${dealSnapshot.cleanbiScore}/100)`,
            `Asking Price: ${fmtUsd(dealSnapshot.askingPrice)} | Target Offer: ${fmtUsd(dealSnapshot.targetOfferPrice)}`,
            `DSCR: ${dealSnapshot.dscr.toFixed(2)}x`,
          ].join('\n'),
          startIso: startDt.toISOString(),
          endIso: endDt.toISOString(),
          attendeeEmail: eventAttendee.trim() || undefined,
          attachGoogleMeet: attachMeetLink,
        });
        setEvents((prev) => [created, ...prev]);
        setStatusMsg(`Scheduled "${created.summary}" on your primary Google Calendar.`);
      },
    });
  }

  function promptDeleteEvent(ev: CalendarEventSummary) {
    requestConfirmation({
      title: 'Delete Google Calendar Event?',
      actionLabel: 'Delete Event',
      tone: 'danger',
      targetDescription: `Permanently delete "${ev.summary}" from your primary Google Calendar. This cannot be undone.`,
      affectedDetails: [
        `Scheduled: ${fmtDateTimeLocal(ev.startIso)}`,
        ev.location ? `Location: ${ev.location}` : `Event ID: ${ev.id}`,
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        await deleteCalendarEvent(tok, ev.id);
        setEvents((prev) => prev.filter((item) => item.id !== ev.id));
        setStatusMsg(`Removed "${ev.summary}" from Google Calendar.`);
      },
    });
  }

  async function handleCreateMeetSpace() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('create-meet');
    setErrorMsg(null);
    try {
      const space = await createMeetSpace(tok, meetAccessType);
      setActiveMeetSpace(space);
      setStatusMsg(`Created Google Meet room (${space.meetingCode || space.name}).`);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptToggleMeetAccess(nextType: 'OPEN' | 'TRUSTED') {
    if (!activeMeetSpace) return;
    requestConfirmation({
      title: 'Update Google Meet Access Settings?',
      actionLabel: 'Update Access',
      targetDescription: `Change access permissions for Meet space "${activeMeetSpace.meetingCode || activeMeetSpace.name}" from ${activeMeetSpace.accessType} to ${nextType}.`,
      affectedDetails: [
        nextType === 'OPEN'
          ? 'Anyone with the meeting link can knock/join directly.'
          : 'Only invited guests & organization members join without knocking.',
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const updated = await updateMeetSpaceAccess(tok, activeMeetSpace.name, nextType);
        setActiveMeetSpace(updated);
        setStatusMsg(`Updated Meet space access to ${updated.accessType}.`);
      },
    });
  }

  // ---- DRIVE DEAL ROOM & BUNDLE HANDLERS ----
  async function handleBrowseDriveFiles(folderId?: string) {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('browse-drive');
    setErrorMsg(null);
    try {
      const files = await listRecentWorkspaceFiles(tok, undefined, folderId);
      setDriveFiles(files);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateDriveFolder() {
    const tok = await ensureToken();
    if (!tok) return;
    setBusyAction('create-folder');
    setErrorMsg(null);
    try {
      const folder = await createDealDriveFolder(tok, dealSnapshot.propertyLabel);
      setActiveDriveFolder(folder);
      const files = await listRecentWorkspaceFiles(tok, undefined, folder.id);
      setDriveFiles(files);
      setStatusMsg(`Created Google Drive Deal Room folder "${folder.name}". New Sheets, Slides & Forms will be organized here.`);
    } catch (err) {
      handleWorkspaceError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function promptMoveExistingFileToDealFolder(file: DriveWorkspaceFile) {
    if (!activeDriveFolder) return;
    requestConfirmation({
      title: 'Move Drive File into Deal Room Folder?',
      actionLabel: 'Move File',
      targetDescription: `Move "${file.name}" into your Drive Deal Room folder "${activeDriveFolder.name}".`,
      affectedDetails: [
        `File ID: ${file.id}`,
        `Target Folder: ${activeDriveFolder.name}`,
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        await moveFileToDriveFolder(tok, file.id, activeDriveFolder.id);
        const refreshed = await listRecentWorkspaceFiles(tok, undefined, activeDriveFolder.id);
        setDriveFiles(refreshed);
        setStatusMsg(`Organized "${file.name}" inside "${activeDriveFolder.name}".`);
      },
    });
  }

  function promptCreateFullDealRoomBundle() {
    requestConfirmation({
      title: 'Generate Full Bank & Investor Deal Room Bundle?',
      actionLabel: 'Create Deal Room Bundle',
      targetDescription: `Create an organized Google Drive Deal Room folder for "${dealSnapshot.propertyLabel}" containing a live Pro Forma Sheet, a ${
        deckAudience === 'bank_sba'
          ? 'Bank / SBA 7(a) Credit Deck'
          : deckAudience === 'investor_pitch'
            ? 'Investor Equity Pitch Deck'
            : 'Broker BOV Deck'
      }, and a Seller Diligence Form.`,
      affectedDetails: [
        '1. Create Google Drive Folder: WashBizHub Deal Room',
        '2. Create & populate Google Sheet: Deal Pro Forma + DSCR model',
        '3. Create 4-slide Google Slides Presentation for Banks/Investors',
        '4. Create 5-question Seller Diligence Google Form',
      ],
      onConfirm: async () => {
        const tok = await ensureToken();
        if (!tok) return;
        const folder = await createDealDriveFolder(tok, dealSnapshot.propertyLabel);
        const [sheet, deck, form] = await Promise.all([
          createDealProFormaSpreadsheet(tok, dealSnapshot),
          createInvestmentBovPresentation(tok, dealSnapshot, deckAudience),
          createSellerDiligenceForm(tok, dealSnapshot.propertyLabel),
        ]);
        await Promise.all([
          moveFileToDriveFolder(tok, sheet.spreadsheetId, folder.id),
          moveFileToDriveFolder(tok, deck.presentationId, folder.id),
          moveFileToDriveFolder(tok, form.formId, folder.id),
        ]);
        setActiveDriveFolder(folder);
        setActiveSheet(sheet);
        setActiveDeck(deck);
        setActiveForm(form);
        const folderContents = await listRecentWorkspaceFiles(tok, undefined, folder.id);
        setDriveFiles(folderContents);
        setActiveTab('drive');
        setStatusMsg(`Built complete Google Drive Deal Room "${folder.name}" with Sheets Pro Forma, Slides Deck, and Seller Form.`);
      },
    });
  }

  return (
    <section
      aria-label="Google Workspace Deal Suite"
      data-testid="google-workspace-suite"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      {/* Top Navy Industrial Banner */}
      <div className="bg-[#0A1628] px-5 py-4 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#C8A661]/35">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Google Workspace Deal Room · Sheets · Slides · Forms · Calendar · Meet · Drive</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Sync Underwriting Directly to Google Workspace
          </h2>
          <p className="text-xs text-slate-300">
            Active Deal:{' '}
            <strong className="text-white">{dealSnapshot.propertyLabel}</strong> · Grade{' '}
            <span className="font-mono text-[#E5C989] font-bold">
              {dealSnapshot.cleanbiGrade} ({dealSnapshot.cleanbiScore})
            </span>{' '}
            · Ask <span className="font-mono text-white">{fmtUsd(dealSnapshot.askingPrice)}</span> · DSCR{' '}
            <span className="font-mono text-[#2BB5B2] font-bold">
              {dealSnapshot.dscr.toFixed(2)}x
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {needsAuth ? (
            <button
              type="button"
              onClick={() => void handleGoogleLogin()}
              disabled={isLoggingIn}
              data-testid="workspace-google-signin-btn"
              className="gsi-material-button inline-flex items-center gap-2.5 h-10 px-4 rounded-md bg-white hover:bg-slate-100 text-[#1F1F1F] border border-[#747775]/40 text-xs font-semibold shadow-xs transition-colors disabled:opacity-60"
            >
              <span className="w-4 h-4 shrink-0" aria-hidden="true">
                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="block w-full h-full">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </span>
              <span>{isLoggingIn ? 'Connecting Google Workspace...' : 'Sign in with Google'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-xs font-semibold text-emerald-200">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="truncate max-w-[200px]">
                  {workspaceUser?.email || 'Workspace Connected'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void handleDisconnectWorkspace()}
                className="px-2.5 py-1.5 rounded-md border border-slate-700 hover:border-slate-500 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sub-App Switcher */}
      <div className="px-4 sm:px-5 py-2.5 bg-[#F8FAFC] border-b border-slate-200 overflow-x-auto">
        <div className="inline-flex items-center gap-1.5" role="tablist" aria-label="Google Workspace apps">
          {WORKSPACE_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`workspace-tab-${item.id}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#0A1628] text-[#E5C989] shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Status & Error Alerts */}
      <div className="p-5 space-y-5">
        {errorMsg && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
            {statusMsg}
          </div>
        )}

        {needsAuth ? (
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-6 space-y-5">
            <div className="text-center space-y-3">
              <h3 className="text-base font-bold text-[#0A1628]">
                Connect Google Workspace to Launch Your Acquisition &amp; Consulting Suite
              </h3>
              <p className="text-xs text-slate-600 max-w-2xl mx-auto leading-relaxed">
                Authenticate once to export live underwriting to Sheets, generate Bank &amp; Investor Slides decks, send Seller Diligence Forms, claim Calendar consulting appointments, launch Google Meet rooms, and organize files in Drive. Tokens remain strictly in memory for this session.
              </p>
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin()}
                  disabled={isLoggingIn}
                  className="gsi-material-button inline-flex items-center gap-3 min-h-[44px] px-5 py-2.5 rounded-md bg-white hover:bg-slate-50 text-[#1F1F1F] border border-[#747775]/45 text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
                >
                  <span className="w-5 h-5 shrink-0" aria-hidden="true">
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="block w-full h-full">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </span>
                  <span>{isLoggingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Sheets Pro Forma Export</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Publish institutional SBA 7(a), DSCR, SDE, and CLEANBI™ tables directly into client-ready spreadsheets.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <Presentation className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  <span>Bank &amp; Investor Pitch Decks</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Build formatted 4-slide Google Slides decks tailored for SBA 7(a) credit officers or equity partners.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <Calendar className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Consulting Date Booking</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Check free/busy availability and claim consulting calls, lender reviews, or store walkthroughs with auto Meet links.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <Video className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>Dedicated Meet Advisory Room</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Spin up instant trusted or open Google Meet spaces for paid advisory sessions, broker calls, and lender check-ins.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <ClipboardList className="w-3.5 h-3.5 text-purple-600" aria-hidden="true" />
                  <span>Seller Water-Bill Intake Forms</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Generate and monitor structured seller diligence questionnaires for water bills, lease options, and machine age.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                  <FolderOpen className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Drive Deal Room Folders</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Organize every exported spreadsheet, investor deck, and intake form into one clean Google Drive folder per store.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Recommended Quick-Build Deal Room Action Strip */}
            <div className="rounded-lg border border-[#C8A661]/40 bg-[#F8FAFC] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-bold text-[#0A1628]">
                    {activeDriveFolder
                      ? `Filing Target: ${activeDriveFolder.name}`
                      : 'Recommended: Build Complete Bank & Investor Deal Room in Drive'}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {activeDriveFolder
                      ? 'New Sheets, Slides decks, and Forms created in this session will auto-file into this Google Drive folder.'
                      : 'Generate a Drive Folder + Pro Forma Sheet + Bank/Investor Slides Deck + Seller Intake Form in one step.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeDriveFolder && (
                  <a
                    href={activeDriveFolder.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1"
                  >
                    <span>Open Folder</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={promptCreateFullDealRoomBundle}
                  className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                >
                  <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Build Full Deal Room</span>
                </button>
              </div>
            </div>

            {/* ============================================================ */}
            {/* 1. GOOGLE SHEETS                                             */}
            {/* ============================================================ */}
            {activeTab === 'sheets' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Deal Pro Forma &amp; Multi-Store Underwriting Spreadsheets
                    </h3>
                    <p className="text-xs text-slate-500">
                      Export active deal metrics to a new Google Sheet or inspect/append to an existing spreadsheet (auto-reads real sheet tab names).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleBrowseRecentSheets()}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Browse My Sheets</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCreateProFormaSheet()}
                      className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                    >
                      {busyAction === 'create-sheet' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Export Deal to New Sheet</span>
                    </button>
                  </div>
                </div>

                {recentSheets.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {recentSheets.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => void handleInspectSheet(f.id)}
                        className="text-left p-2.5 rounded-md border border-slate-200 hover:border-[#C8A661] bg-[#F8FAFC] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#0A1628] truncate">{f.name}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                          ID: {f.id}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleInspectSheet(sheetIdInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={sheetIdInput}
                    onChange={(e) => setSheetIdInput(e.target.value)}
                    placeholder="Paste any Google Spreadsheet ID to inspect..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction) || !sheetIdInput.trim()}
                    className="min-h-[38px] px-4 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0A1628] disabled:opacity-50"
                  >
                    Load Sheet
                  </button>
                </form>

                {activeSheet && (
                  <div className="rounded-lg border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#0A1628]">{activeSheet.title}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {activeSheet.sheetTitles.map((tabName) => (
                            <button
                              key={tabName}
                              type="button"
                              onClick={() => void handleInspectSheet(activeSheet.spreadsheetId, tabName)}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                activeSheet.activeSheetTitle === tabName
                                  ? 'bg-[#0A1628] text-[#E5C989]'
                                  : 'bg-white border border-slate-200 text-slate-600'
                              }`}
                            >
                              {tabName}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={promptAppendSheetRow}
                          className="min-h-[34px] px-3 py-1 rounded bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold"
                        >
                          + Append Active Deal Row
                        </button>
                        <a
                          href={activeSheet.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1"
                        >
                          <span>Open in Sheets</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-left border-collapse text-xs">
                        <tbody className="divide-y divide-slate-100">
                          {activeSheet.previewRows.length === 0 ? (
                            <tr>
                              <td className="p-4 text-slate-500">Tab "{activeSheet.activeSheetTitle}" is empty.</td>
                            </tr>
                          ) : (
                            activeSheet.previewRows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold' : ''}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-1.5 border-r border-slate-100 last:border-r-0 whitespace-nowrap">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* 2. GOOGLE SLIDES                                             */}
            {/* ============================================================ */}
            {activeTab === 'slides' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Bank, Investor &amp; Broker Slides Deck Generator
                    </h3>
                    <p className="text-xs text-slate-500">
                      Generate a 4-slide Google Slides presentation tailored for SBA 7(a) banks, equity investors, or broker BOV reviews.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Slides Presentation Audience"
                      value={deckAudience}
                      onChange={(e) => setDeckAudience(e.target.value as DeckAudience)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#0A1628]"
                    >
                      <option value="bank_sba">Bank / SBA 7(a) Lender Deck</option>
                      <option value="investor_pitch">Investor / Equity Partner Pitch</option>
                      <option value="bov">Broker Opinion of Value (BOV)</option>
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleBrowseRecentDecks()}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Browse My Decks</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCreateSlidesDeck()}
                      className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                    >
                      {busyAction === 'create-deck' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {deckAudience === 'bank_sba'
                          ? 'Create Bank / SBA Deck'
                          : deckAudience === 'investor_pitch'
                            ? 'Create Investor Pitch Deck'
                            : 'Generate 4-Slide BOV Deck'}
                      </span>
                    </button>
                  </div>
                </div>

                {recentDecks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {recentDecks.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => void handleInspectDeck(f.id)}
                        className="text-left p-2.5 rounded-md border border-slate-200 hover:border-[#C8A661] bg-[#F8FAFC] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#0A1628] truncate">{f.name}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                          ID: {f.id}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleInspectDeck(deckIdInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={deckIdInput}
                    onChange={(e) => setDeckIdInput(e.target.value)}
                    placeholder="Paste any Google Slides Presentation ID..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction) || !deckIdInput.trim()}
                    className="min-h-[38px] px-4 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0A1628] disabled:opacity-50"
                  >
                    Load Deck
                  </button>
                </form>

                {activeDeck && (
                  <div className="rounded-lg border border-slate-200 p-4 bg-[#F8FAFC] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#0A1628]">{activeDeck.title}</div>
                        <div className="text-xs text-slate-500">
                          {activeDeck.slideCount} {activeDeck.slideCount === 1 ? 'slide' : 'slides'}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={promptAppendSlide}
                          className="min-h-[34px] px-3 py-1 rounded bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold"
                        >
                          + Append Deal Snapshot Slide
                        </button>
                        <a
                          href={activeDeck.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1"
                        >
                          <span>Open in Slides</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeDeck.slideTitles.map((slideTitle, idx) => (
                        <div
                          key={`${idx}-${slideTitle}`}
                          className="p-2.5 rounded bg-white border border-slate-200 text-xs text-slate-700 flex items-center gap-2"
                        >
                          <span className="px-1.5 py-0.5 rounded bg-[#0A1628] text-[#E5C989] font-mono text-[10px] font-bold">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-medium">{slideTitle}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* 3. GOOGLE FORMS                                              */}
            {/* ============================================================ */}
            {activeTab === 'forms' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Seller Diligence &amp; Water-Bill Intake Forms
                    </h3>
                    <p className="text-xs text-slate-500">
                      Generate a structured seller verification questionnaire or inspect live form submissions.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleBrowseRecentForms()}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Browse My Forms</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCreateSellerForm()}
                      className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                    >
                      {busyAction === 'create-form' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Create Seller Diligence Form</span>
                    </button>
                  </div>
                </div>

                {recentForms.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {recentForms.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => void handleInspectForm(f.id)}
                        className="text-left p-2.5 rounded-md border border-slate-200 hover:border-[#C8A661] bg-[#F8FAFC] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#0A1628] truncate">{f.name}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                          ID: {f.id}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleInspectForm(formIdInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={formIdInput}
                    onChange={(e) => setFormIdInput(e.target.value)}
                    placeholder="Paste any Google Form ID to inspect questions & responses..."
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction) || !formIdInput.trim()}
                    className="min-h-[38px] px-4 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0A1628] disabled:opacity-50"
                  >
                    Load Form
                  </button>
                </form>

                {activeForm && (
                  <div className="rounded-lg border border-slate-200 p-4 bg-[#F8FAFC] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#0A1628]">{activeForm.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {activeForm.questions.length} questions · {activeForm.responses.length}{' '}
                          {activeForm.responses.length === 1 ? 'response' : 'responses'}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => copyText('form-link', activeForm.responderUri)}
                          className="min-h-[34px] px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                        >
                          {copiedKey === 'form-link' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedKey === 'form-link' ? 'Copied Share URL' : 'Copy Seller URL'}</span>
                        </button>
                        <a
                          href={activeForm.responderUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] px-3 py-1 rounded bg-[#0A1628] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1"
                        >
                          <span>Open Form</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Questions
                        </div>
                        <ol className="space-y-1.5 text-xs text-slate-700 list-decimal list-inside">
                          {activeForm.questions.map((q) => (
                            <li key={q.itemId}>{q.title}</li>
                          ))}
                        </ol>
                        <div className="pt-2 border-t border-slate-100 flex gap-2">
                          <input
                            type="text"
                            value={customFormQuestion}
                            onChange={(e) => setCustomFormQuestion(e.target.value)}
                            placeholder="Add custom diligence question..."
                            className="flex-1 min-h-[34px] px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                          />
                          <button
                            type="button"
                            disabled={!customFormQuestion.trim()}
                            onClick={promptAddFormQuestion}
                            className="min-h-[34px] px-3 py-1 rounded bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold disabled:opacity-50"
                          >
                            + Add
                          </button>
                        </div>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Seller Submissions
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleInspectForm(activeForm.formId)}
                            className="text-[11px] font-semibold text-[#1B365D] hover:underline inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            <span>Refresh</span>
                          </button>
                        </div>
                        {activeForm.responses.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No seller responses yet. Share the form link above to collect verified water bills and lease terms.
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto">
                            {activeForm.responses.map((resp) => (
                              <div key={resp.responseId} className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px]">
                                <div className="font-semibold text-[#0A1628]">
                                  {resp.respondentEmail || 'Anonymous Seller'} · {fmtDateTimeLocal(resp.lastSubmittedTime)}
                                </div>
                                <div className="text-slate-600 mt-1 space-y-0.5">
                                  {resp.answers.map((a) => (
                                    <div key={a.questionId}>{a.value}</div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* 4. GOOGLE CALENDAR                                           */}
            {/* ============================================================ */}
            {activeTab === 'calendar' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 space-y-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Claim Date for Consulting Call / Store Review
                    </h3>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCheckDayAvailability()}
                      className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#0A1628] inline-flex items-center gap-1"
                    >
                      <Clock className="w-3 h-3 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Check Date Availability</span>
                    </button>
                  </div>

                  {/* Quick Consulting Booking Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    {CONSULTING_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setEventSummary(
                            `${preset.titlePrefix} — ${dealSnapshot.propertyLabel}`
                          );
                          setEventDurationMin(preset.durationMin);
                          setAttachMeetLink(preset.withMeet);
                        }}
                        className="px-2 py-1 rounded bg-white border border-slate-200 hover:border-[#C8A661] text-[11px] font-semibold text-[#0A1628] transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {busySlots !== null && (
                    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-[11px]">
                      <div className="font-bold text-[#0A1628] mb-1">
                        Availability for {eventDate}:
                      </div>
                      {busySlots.length === 0 ? (
                        <span className="text-emerald-700 font-medium">
                          All day open — select your preferred time slot below.
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 text-amber-800">
                          {busySlots.map((slot, idx) => (
                            <span
                              key={`${slot.start}-${idx}`}
                              className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-mono text-[10px]"
                            >
                              Busy: {fmtDateTimeLocal(slot.start)} – {fmtDateTimeLocal(slot.end)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs">
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700">Appointment Title</span>
                      <input
                        type="text"
                        value={eventSummary}
                        onChange={(e) => setEventSummary(e.target.value)}
                        className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block space-y-1">
                        <span className="font-semibold text-slate-700">Date</span>
                        <input
                          type="date"
                          value={eventDate}
                          onChange={(e) => {
                            setEventDate(e.target.value);
                            setBusySlots(null);
                          }}
                          className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-semibold text-slate-700">Start Time</span>
                        <input
                          type="time"
                          value={eventTime}
                          onChange={(e) => setEventTime(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-semibold text-slate-700">Minutes</span>
                        <input
                          type="number"
                          min={15}
                          max={240}
                          step={15}
                          value={eventDurationMin}
                          onChange={(e) => setEventDurationMin(Number(e.target.value) || 45)}
                          className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700">
                        Invite Client / Seller / Banker / Investor (Optional Email)
                      </span>
                      <input
                        type="email"
                        value={eventAttendee}
                        onChange={(e) => setEventAttendee(e.target.value)}
                        placeholder="client@washbizhub.com"
                        className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attachMeetLink}
                        onChange={(e) => setAttachMeetLink(e.target.checked)}
                        className="rounded border-slate-300 text-[#0A1628]"
                      />
                      <span className="font-medium text-slate-700">
                        Auto-attach a Google Meet video conferencing link
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={promptScheduleEvent}
                      className="w-full min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold transition-colors"
                    >
                      Review &amp; Claim Date on Google Calendar
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Upcoming Calendar Schedule
                    </h3>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleLoadEvents()}
                      className="min-h-[34px] px-3 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${busyAction === 'load-events' ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Sync Calendar</span>
                    </button>
                  </div>

                  {events.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                      Click &ldquo;Sync Calendar&rdquo; to load upcoming store walks and deal reviews from your Google Calendar.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {events.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-lg border border-slate-200 bg-white flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-[#0A1628] truncate">{ev.summary}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {fmtDateTimeLocal(ev.startIso)}
                            </div>
                            {ev.location && (
                              <div className="text-[11px] text-slate-600 truncate">{ev.location}</div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {ev.hangoutLink && (
                                <a
                                  href={ev.hangoutLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2BB5B2] hover:underline"
                                >
                                  <Video className="w-3 h-3" aria-hidden="true" />
                                  <span>Join Meet</span>
                                </a>
                              )}
                              {ev.htmlLink && (
                                <a
                                  href={ev.htmlLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#0A1628]"
                                >
                                  <span>Calendar</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => promptDeleteEvent(ev)}
                            aria-label={`Delete ${ev.summary}`}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* 5. GOOGLE MEET                                               */}
            {/* ============================================================ */}
            {activeTab === 'meet' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Consulting &amp; Deal Advisory Room (Google Meet)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Spin up an instant Google Meet room for 1:1 buyer/seller consulting, bank underwriting calls, or investor presentations.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Google Meet Access Type"
                      value={meetAccessType}
                      onChange={(e) => setMeetAccessType(e.target.value as 'TRUSTED' | 'OPEN')}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#0A1628]"
                    >
                      <option value="TRUSTED">Trusted Guests Only</option>
                      <option value="OPEN">Open Link Access</option>
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCreateMeetSpace()}
                      className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                    >
                      {busyAction === 'create-meet' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Video className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Create Consulting Meet Room</span>
                    </button>
                  </div>
                </div>

                {activeMeetSpace ? (
                  <div className="rounded-lg border border-[#C8A661]/45 bg-[#0A1628] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                        Live Google Meet Consulting Room · {activeMeetSpace.accessType} Access
                      </div>
                      <div className="text-base font-bold font-mono">
                        {activeMeetSpace.meetingCode || activeMeetSpace.name}
                      </div>
                      <div className="text-xs text-slate-300 break-all">
                        {activeMeetSpace.meetingUri}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText('meet-uri', activeMeetSpace.meetingUri)}
                        className="min-h-[38px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {copiedKey === 'meet-uri' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedKey === 'meet-uri' ? 'Copied Link' : 'Copy Link'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          promptToggleMeetAccess(
                            activeMeetSpace.accessType === 'OPEN' ? 'TRUSTED' : 'OPEN'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold text-white"
                      >
                        Switch to {activeMeetSpace.accessType === 'OPEN' ? 'TRUSTED' : 'OPEN'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMeetLink(true);
                          setActiveTab('calendar');
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-md border border-[#2BB5B2]/50 bg-[#2BB5B2]/15 hover:bg-[#2BB5B2]/25 text-xs font-semibold text-[#6ee7e4]"
                      >
                        Claim Date on Calendar
                      </button>
                      {activeMeetSpace.meetingUri && (
                        <a
                          href={activeMeetSpace.meetingUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <span>Launch Meet</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                    Create an instant Google Meet room above to host buyer/seller consulting, SBA underwriting calls, or investor walkthroughs.
                  </div>
                )}
              </div>
            )}

            {/* ============================================================ */}
            {/* 6. GOOGLE DRIVE DEAL ROOM                                    */}
            {/* ============================================================ */}
            {activeTab === 'drive' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      Google Drive Deal Room &amp; Folder Archive
                    </h3>
                    <p className="text-xs text-slate-500">
                      Create a dedicated Drive folder for this laundromat deal, browse Drive assets, or file existing Sheets/Slides/Forms cleanly.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleBrowseDriveFiles()}
                      className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Browse All Drive Files</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleCreateDriveFolder()}
                      className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-55"
                    >
                      {busyAction === 'create-folder' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Create Deal Drive Folder</span>
                    </button>
                  </div>
                </div>

                {activeDriveFolder && (
                  <div className="rounded-lg border border-[#C8A661]/45 bg-[#0A1628] text-white p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#C8A661]">
                        Active Deal Room Folder
                      </div>
                      <div className="text-sm font-bold">{activeDriveFolder.name}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleBrowseDriveFiles(activeDriveFolder.id)}
                        className="min-h-[34px] px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
                      >
                        Refresh Folder
                      </button>
                      <a
                        href={activeDriveFolder.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-3 py-1 rounded bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <span>Open in Drive</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}

                {driveFiles.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                    Click &ldquo;Create Deal Drive Folder&rdquo; or &ldquo;Browse All Drive Files&rdquo; to inspect and organize your underwriting documents.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {driveFiles.map((file) => {
                      const isFolder = file.mimeType === MIME_FOLDER;
                      const inActiveFolder =
                        activeDriveFolder && file.parents?.includes(activeDriveFolder.id);
                      return (
                        <div
                          key={file.id}
                          className="p-3 rounded-lg border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#0A1628] truncate">{file.name}</div>
                            <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                              {isFolder
                                ? 'Drive Folder'
                                : file.mimeType.includes('spreadsheet')
                                  ? 'Google Sheet'
                                  : file.mimeType.includes('presentation')
                                    ? 'Google Slides'
                                    : file.mimeType.includes('form')
                                      ? 'Google Form'
                                      : 'Drive File'}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold text-[#0A1628] inline-flex items-center gap-1"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            )}
                            {isFolder ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDriveFolder({
                                    id: file.id,
                                    name: file.name,
                                    webViewLink:
                                      file.webViewLink ||
                                      `https://drive.google.com/drive/folders/${file.id}`,
                                  });
                                  void handleBrowseDriveFiles(file.id);
                                }}
                                className="px-2 py-1 rounded bg-[#0A1628] text-[#E5C989] text-[11px] font-semibold"
                              >
                                Set Target Folder
                              </button>
                            ) : (
                              activeDriveFolder &&
                              !inActiveFolder && (
                                <button
                                  type="button"
                                  onClick={() => promptMoveExistingFileToDealFolder(file)}
                                  className="px-2 py-1 rounded bg-[#C8A661] text-[#0A1628] text-[11px] font-bold"
                                >
                                  Move to Folder
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <WorkspaceConfirmModal
        pending={pendingConfirm}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
      />
    </section>
  );
}
