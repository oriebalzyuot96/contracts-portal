import { Provider } from '@angular/core';
import { ClockService } from './core/services/clock/clock.service';
import { CollaborationService } from './core/services/collaboration/collaboration.service';
import { CommentLayoutService } from './core/services/comment-layout/comment-layout.service';
import { DisplayService } from './core/services/display/display.service';
import { EditorFeaturesService } from './core/services/editor-features/editor-features.service';
import { EditorCommandsService } from './core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from './core/services/editor-session/editor-session.service';
import { FeedbackService } from './core/services/feedback/feedback.service';
import { FieldsUiService } from './core/services/fields-ui/fields-ui.service';
import { FileActionsService } from './core/services/file-actions/file-actions.service';
import { I18nService } from './core/services/i18n/i18n.service';
import { ListsService } from './core/services/lists/lists.service';
import { PageSetupService } from './core/services/page-setup/page-setup.service';
import { LayoutToolsService } from './core/services/layout-tools/layout-tools.service';
import { DesignStoreService } from './core/services/design/design-store.service';
import { WatermarkService } from './core/services/watermark/watermark.service';
import { FormControlsService } from './core/services/form-controls/form-controls.service';
import { ProtectionService } from './core/services/protection/protection.service';
import { ReviewService } from './core/services/review/review.service';
import { ReferencesService } from './core/services/references/references.service';
import { LocalRoleProvider } from './core/services/roles/local-role-provider.service';
import { LoggedInRoleProvider } from './core/services/roles/logged-in-role-provider.service';
import { ROLE_PROVIDER } from './core/services/roles/role-provider.token';
import { SecureFileService } from './core/services/secure-file/secure-file.service';
import { SigningService } from './core/services/signing/signing.service';
import { SoundService } from './core/services/sound/sound.service';
import { SpellCheckerService } from './core/services/spell-checker/spell-checker.service';
import { StorageService } from './core/services/storage/storage.service';
import { ImproveService } from './core/services/improve/improve.service';
import { StylesService } from './core/services/styles/styles.service';
import { ThemeService } from './core/services/theme/theme.service';
import { DictationService } from './core/services/dictation/dictation.service';
import { DictationEditsService } from './core/services/dictation/dictation-edits.service';
import { MicLevelService } from './core/services/dictation/mic-level.service';
import { VoiceActionsService } from './core/services/dictation/voice-actions.service';
import { VoiceDictionaryService } from './core/services/dictation/voice-dictionary.service';
import { ReadAloudService } from './core/services/read-aloud/read-aloud.service';
import { CompanyLibraryService } from './core/services/gallery/company-library.service';
import { GalleryService } from './core/services/gallery/gallery.service';
import { InsertGalleryService } from './core/services/insert-gallery/insert-gallery.service';
import { VersionsService } from './core/services/versions/versions.service';
import { ViewportService } from './core/services/viewport/viewport.service';
import { RecipientsService } from './core/services/recipients/recipients.service';
import { WordFieldsBackendService } from './core/services/word-fields-backend/word-fields-backend.service';
import { ContractToolsService } from './core/services/contract-tools/contract-tools.service';
import { AutosaveService } from './core/services/autosave/autosave.service';
import { TypingAssistService } from './core/services/typing-assist/typing-assist.service';
import { AppearanceService } from './core/services/appearance/appearance.service';
import { EditorEventsService } from './core/services/events/editor-events.service';
import { CommandRegistryService } from './core/services/command-registry/command-registry.service';
import { ClauseLockService } from './core/services/clause-lock/clause-lock.service';
import { SectionMoveService } from './core/services/section-move/section-move.service';
import { PasteOptionsService } from './core/services/paste-options/paste-options.service';
import { CompareReportService } from './core/services/compare-report/compare-report.service';
import { CompareDocumentsService } from './core/services/compare-documents/compare-documents.service';
import { ClauseLibraryService } from './core/services/clause-library/clause-library.service';
import { MentionsService } from './core/services/mentions/mentions.service';
import { ObjectCommandsService } from './core/services/object-commands/object-commands.service';
import { ChartsService } from './core/services/charts/charts.service';
import { FontworkService } from './core/services/fontwork/fontwork.service';
import { MailMergeService } from './core/services/mail-merge/mail-merge.service';
import { TableFormulaService } from './core/services/table-formula/table-formula.service';
import { PdfImportService } from './core/services/pdf-import/pdf-import.service';
import { WordOcrLoaderService } from './core/services/ocr/word-ocr-loader.service';
import { ShellShortcutsService } from './core/services/shell-shortcuts/shell-shortcuts.service';
import { ShellMenuService } from './core/services/shell-menu/shell-menu.service';
import { ShellVersionsService } from './core/services/shell-versions/shell-versions.service';
import { ShellModeService } from './core/services/shell-mode/shell-mode.service';
import { VoiceHelpService } from './core/services/voice-help/voice-help.service';
import { BookReaderService } from './core/services/book-reader/book-reader.service';
import { ThumbnailStyleService } from './core/services/thumbnail-style/thumbnail-style.service';
import { ShellViewEventsService } from './core/services/shell-view-events/shell-view-events.service';

/** Every editor service, provided on the editor's root so each editor on a page has its own and nothing outlives it. */
export const EDITOR_PROVIDERS: Provider[] = [
  EditorFeaturesService,
  StorageService,
  ThumbnailStyleService,
  BookReaderService,
  VoiceHelpService,
  I18nService,
  FeedbackService,
  SpellCheckerService,
  ThemeService,
  VersionsService,
  ViewportService,
  EditorSessionService,
  FieldsUiService,
  CommentLayoutService,
  EditorCommandsService,
  ObjectCommandsService,
  ChartsService,
  FontworkService,
  MailMergeService,
  TableFormulaService,
  ReviewService,
  SigningService,
  FileActionsService,
  PdfImportService,
  WordOcrLoaderService,
  PageSetupService,
  LayoutToolsService,
  WatermarkService,
  DesignStoreService,
  FormControlsService,
  ClockService,
  ImproveService,
  StylesService,
  ListsService,
  ProtectionService,
  SecureFileService,
  LocalRoleProvider,
  LoggedInRoleProvider,
  { provide: ROLE_PROVIDER, useExisting: LoggedInRoleProvider },
  SoundService,
  DisplayService,
  DictationService,
  DictationEditsService,
  MicLevelService,
  ReadAloudService,
  ReferencesService,
  CompanyLibraryService,
  GalleryService,
  InsertGalleryService,
  RecipientsService,
  WordFieldsBackendService,
  VoiceActionsService,
  VoiceDictionaryService,
  ContractToolsService,
  AutosaveService,
  TypingAssistService,
  AppearanceService,
  CollaborationService,
  EditorEventsService,
  ClauseLockService,
  SectionMoveService,
  CommandRegistryService,
  PasteOptionsService,
  CompareReportService,
  CompareDocumentsService,
  ClauseLibraryService,
  MentionsService,
  ShellShortcutsService,
  ShellMenuService,
  ShellVersionsService,
  ShellModeService,
  ShellViewEventsService,
];
