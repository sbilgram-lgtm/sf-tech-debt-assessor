import {
  DebtItem,
  CategoryScore,
  AssessmentResult,
  AutomationData,
  ApexData,
  DataModelData,
  ServiceCloudData,
  ValidationRuleData,
  SharingSecurityData,
  IntegrationData,
  TestCoverageData,
  OrgLimitsData,
  DuplicateRulesData,
  ReportsDashboardsData,
  EmailTemplatesData,
  PlatformEventsData,
  ManagedPackagesData,
  CustomMetadataData,
  RecordTypesLayoutsData,
  EinsteinAIData,
  ExperienceCloudData,
  ConnectedAppSecurityData,
  LwcData,
  OmniStudioData,
  PerformanceData,
  NotesAttachmentsData,
  FlowQualityData,
  AuraData
} from '../types/assessment';

const SEVERITY_WEIGHTS = {
  critical: 10,
  high: 7,
  medium: 4,
  low: 2
};

function createDebtItem(
  category: DebtItem['category'],
  severity: DebtItem['severity'],
  title: string,
  description: string,
  recommendation: string,
  metadata?: Record<string, any>
): DebtItem {
  return {
    id: `${category}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    category,
    severity,
    title,
    description,
    recommendation,
    metadata
  };
}

// Estimate compiled Salesforce formula size from raw formula text.
// Cross-object references (dot-traversals) and nested IF/CASE are the primary drivers of
// compiled-size inflation beyond raw character count. Threshold: 3,200 (buffer below 3,900 limit).
function estimateCompiledFormulaLength(formula: string): number {
  if (!formula) return 0;
  const raw = formula.length;
  // Deep cross-object refs (3+ parts: Rel.Obj.Field) inflate most — ~200 chars each
  const deepRefs = (formula.match(/\b\w+\.\w+\.\w+/g) || []).length;
  // Shallow cross-object refs (2 parts: Obj.Field starting with uppercase) — ~80 chars each
  const shallowRefs = (formula.match(/\b[A-Z]\w*\.\w+(?!\.\w)/g) || []).length;
  // Nested IF/CASE adds overhead — ~50 chars each
  const nestedLogic = (formula.match(/\b(?:IF|CASE)\s*\(/gi) || []).length;
  return raw + deepRefs * 200 + shallowRefs * 80 + nestedLogic * 50;
}

export function assessConfiguration(
  automation: AutomationData,
  validationRules: ValidationRuleData
): CategoryScore {
  const items: DebtItem[] = [];

  // Check for active Workflow Rules (should be migrated to Flows)
  if (automation.workflowRules.length > 0) {
    items.push(createDebtItem(
      'configuration',
      'high',
      `${automation.workflowRules.length} Active Workflow Rules`,
      'Workflow Rules are legacy automation. Salesforce recommends migrating to Flows.',
      'Use the Migrate to Flow tool in Setup to convert Workflow Rules to record-triggered flows.',
      { records: automation.workflowRules.map((r:any) => ({ name: r.Name, detail: r.TableEnumOrId })) }
    ));
  }

  // Check for high total automation count (overlap risk)
  const totalAutomation = (automation.allFlows || []).length + (automation.workflowRules || []).length;
  if (totalAutomation > 50) {
    items.push(createDebtItem(
      'configuration',
      'medium',
      `${totalAutomation} Active Automation Components — Review for Overlap`,
      `${totalAutomation} active flows and workflow rules detected. High automation volume increases the risk of conflicting order-of-execution and makes change impact assessment difficult.`,
      'Audit all active flows and workflow rules. Consolidate multiple flows on the same object into a single record-triggered flow with ordered actions.',
      { count: totalAutomation }
    ));
  }

  // Check for high validation rule count per object
  if (validationRules.validationRules.length > 50) {
    items.push(createDebtItem(
      'configuration',
      'medium',
      `${validationRules.validationRules.length} Active Validation Rules`,
      'A high number of validation rules increases complexity and can impact performance.',
      'Review and consolidate validation rules. Consider using flows for complex validations.',
      { records: validationRules.validationRules.slice(0, 50).map((r: any) => ({ name: r.ValidationName || r.DeveloperName || r.EntityDefinitionId || 'Unknown', detail: r.EntityDefinition?.QualifiedApiName || '' })) }
    ));
  }

  // Check for undocumented validation rules
  const undocumented = validationRules.validationRules.filter(
    (rule: any) => !rule.Description || rule.Description.trim() === ''
  );
  if (undocumented.length > 0) {
    items.push(createDebtItem(
      'configuration',
      'low',
      `${undocumented.length} Validation Rules Without Descriptions`,
      'Validation rules without descriptions make it difficult for admins to understand their purpose.',
      'Add clear descriptions explaining the business rule each validation enforces.',
      { records: undocumented.map((r:any) => ({ name: r.ValidationName || r.DeveloperName || r.EntityDefinitionId })) }
    ));
  }

  // Validation rules with no error message — users see a blank error on failure
  const noErrorMsg = validationRules.validationRules.filter(
    (rule: any) => !rule.ErrorMessage || rule.ErrorMessage.trim() === ''
  );
  if (noErrorMsg.length > 0) {
    items.push(createDebtItem(
      'configuration', 'medium',
      `${noErrorMsg.length} Validation Rule${noErrorMsg.length !== 1 ? 's' : ''} With No Error Message`,
      `${noErrorMsg.length} active validation rule${noErrorMsg.length !== 1 ? 's have' : ' has'} no error message configured. When one of these rules fires, the user sees a blank or generic error with no guidance on how to fix their input.`,
      'Add a clear, user-facing error message to every validation rule explaining what went wrong and what the user needs to change.',
      { records: noErrorMsg.map((r: any) => ({ name: r.ValidationName || r.EntityDefinitionId, detail: 'No error message — users see a blank error when rule fires' })) }
    ));
  }

  // Classic Approval Processes — superseded by Flow Approval Processes (Spring '26)
  const activeApprovals = automation.approvalProcesses || [];
  if (activeApprovals.length > 0) {
    items.push(createDebtItem(
      'configuration',
      'medium',
      `${activeApprovals.length} Classic Approval Process${activeApprovals.length !== 1 ? 'es' : ''} Still Active`,
      `Classic Approval Processes are superseded by Flow Approval Processes as of Spring '26. ${activeApprovals.length} active process${activeApprovals.length !== 1 ? 'es' : ''} found.`,
      'Migrate Classic Approval Processes to Flow Approval Processes using the Approval Process migration tool or by rebuilding in Flow.',
      { records: activeApprovals.slice(0, 50).map((a: any) => ({ name: a.Name, detail: 'Classic Approval Process — superseded in Spring \'26' })) }
    ));
  }

  // Einstein for Flow actions — superseded by Agentforce for Flow (Spring '26)
  const einsteinFlowActions = automation.einsteinFlowActions || [];
  if (einsteinFlowActions.length > 0) {
    items.push(createDebtItem(
      'configuration',
      'low',
      `${einsteinFlowActions.length} Flow${einsteinFlowActions.length !== 1 ? 's' : ''} Using Legacy Einstein for Flow Actions`,
      `Einstein for Flow has been superseded by Agentforce for Flow in Spring '26. ${einsteinFlowActions.length} active flow${einsteinFlowActions.length !== 1 ? 's' : ''} appear to reference legacy Einstein actions.`,
      'Review and migrate flows using Einstein for Flow to Agentforce for Flow actions in the Flow Builder.',
      { records: einsteinFlowActions.slice(0, 50).map((f: any) => ({ name: f.DeveloperName, detail: 'Uses legacy Einstein for Flow — superseded by Agentforce for Flow (Spring \'26)' })) }
    ));
  }

  // Web-to-Case enabled without CAPTCHA — spam risk
  const webToCaseSettings = automation.webToCaseSettings;
  if (webToCaseSettings && webToCaseSettings.EnableWebToCase && !webToCaseSettings.CaseCaptchaEnabledFlag) {
    items.push(createDebtItem(
      'configuration',
      'high',
      'Web-to-Case Enabled Without CAPTCHA — Spam Risk',
      'Web-to-Case is active but CAPTCHA is not enabled. Unprotected web forms are open to spam bots that inflate case volume, consume org limits, and pollute reporting.',
      'Enable CAPTCHA on Web-to-Case in Setup → Feature Settings → Service → Web-to-Case. Use reCAPTCHA v3 (invisible) to avoid friction for legitimate customers.',
      {}
    ));
  }

  // Active Case Auto-Response Rules (legacy)
  const caseAutoResponseRules = automation.caseAutoResponseRules || [];
  if (caseAutoResponseRules.length > 0) {
    items.push(createDebtItem(
      'configuration',
      'low',
      `${caseAutoResponseRules.length} Active Case Auto-Response Rule${caseAutoResponseRules.length !== 1 ? 's' : ''} — Legacy`,
      'Auto-Response Rules are a legacy mechanism. They cannot be triggered by flows, lack dynamic content, and are superseded by Flow-based email responses that support personalization and conditional logic.',
      'Migrate Auto-Response Rules to Flow-triggered email actions using Email Alerts or Messaging components for richer, conditional responses.',
      { records: caseAutoResponseRules.slice(0, 50).map((r: any) => ({ name: r.Name, detail: 'Active Auto-Response Rule' })) }
    ));
  }

  // s-Controls — deprecated, should be removed
  const sControls = automation.sControls || [];
  if (sControls.length > 0) {
    items.push(createDebtItem(
      'configuration', 'critical',
      `${sControls.length} s-Control${sControls.length !== 1 ? 's' : ''} Still Active — Deprecated Technology`,
      's-Controls are a pre-Apex scripting mechanism that was deprecated over a decade ago. They rely on a legacy sandbox execution model that Salesforce no longer supports. Orgs with s-Controls face forced retirement with no migration path except manual replacement.',
      'Identify every s-Control and replace it with an equivalent LWC component, Apex class, or Flow. Log a case with Salesforce if any s-Control functionality is unclear.',
      { records: sControls.slice(0, 30).map((sc: any) => ({ name: sc.Name, detail: 's-Control — deprecated legacy automation' })) }
    ));
  }

  // Pending Approval Process Instances — approvals awaiting a decision
  if ((automation.pendingTimeQueueCount || 0) > 0) {
    items.push(createDebtItem(
      'configuration', 'medium',
      `${automation.pendingTimeQueueCount} Pending Approval Process Instance${automation.pendingTimeQueueCount !== 1 ? 's' : ''} Awaiting Decision`,
      `${automation.pendingTimeQueueCount} approval process instance${automation.pendingTimeQueueCount !== 1 ? 's' : ''} are currently pending a decision. A high count may indicate bottlenecks, abandoned approvals, or approvers who are unavailable. Pending instances will be orphaned if the underlying Classic Approval Process is retired.`,
      'Review pending approval instances for stale or stuck approvals. Reassign or reject approvals blocked by unavailable approvers. Migrate Classic Approval Processes to Flow Approval Processes to maintain approval continuity.',
      { count: automation.pendingTimeQueueCount }
    ));
  }

  // Login Flows configured for privileged access
  const loginFlows = automation.loginFlows || [];
  if (loginFlows.length === 0) {
    items.push(createDebtItem(
      'configuration', 'low',
      'No Login Flows Configured — Additional Auth Enforcement Missing',
      'Login Flows can enforce additional steps (MFA step-up, device trust, terms acceptance) at login. No Login Flows are configured, meaning post-authentication security enforcement relies entirely on profile and permission set settings.',
      'Consider implementing Login Flows for privileged user profiles (System Administrator, API users) to enforce device trust checks or acknowledge terms of use.',
      {}
    ));
  }

  // JavaScript buttons/links — broken in Lightning Experience
  const jsButtons = automation.jsButtons || [];
  if (jsButtons.length > 0) {
    items.push(createDebtItem(
      'configuration', 'high',
      `${jsButtons.length} JavaScript Button${jsButtons.length !== 1 ? 's' : ''} or Custom Link${jsButtons.length !== 1 ? 's' : ''} — Broken in Lightning Experience`,
      `${jsButtons.length} custom button${jsButtons.length !== 1 ? 's' : ''} or link${jsButtons.length !== 1 ? 's' : ''} use inline JavaScript (LinkType = javascript). JavaScript buttons do not execute in Lightning Experience — users clicking them see no response or a silent failure. This was a key check in the Salesforce Optimizer.`,
      'Replace JavaScript buttons with Quick Actions, Lightning Web Components, or Flow-launched actions. Use the Lightning Experience Transition Assistant in Setup to identify all affected buttons.',
      { records: jsButtons.slice(0, 50).map((b: any) => ({ name: b.Name, detail: b.SobjectType || 'Custom button — JavaScript not supported in LEX' })) }
    ));
  }

  // Feed Tracking enabled on excessive objects — storage and performance overhead
  const feedEnabledObjects = automation.feedEnabledObjects || [];
  if (feedEnabledObjects.length > 20) {
    items.push(createDebtItem(
      'configuration', 'medium',
      `Feed Tracking Enabled on ${feedEnabledObjects.length} Objects — Review Scope`,
      `Chatter Feed Tracking is enabled on ${feedEnabledObjects.length} objects. Each tracked object maintains a feed table that grows with every record change. Enabling it broadly — especially on high-volume objects — increases storage consumption and can slow feed queries. The Salesforce Optimizer flagged orgs with excessive feed tracking adoption.`,
      'Audit Feed Tracking in Setup → Chatter → Feed Tracking. Disable tracking on objects where Chatter feed activity is not actively used. Focus tracking on objects with genuine collaboration needs (Cases, Opportunities, custom objects with high user engagement).',
      { records: feedEnabledObjects.slice(0, 50).map((o: any) => ({ name: o.QualifiedApiName, detail: 'Feed Tracking enabled' })) }
    ));
  }

  // Custom Labels with no description
  if ((automation.customLabelsNoDesc || []).length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${automation.customLabelsNoDesc.length} Custom Labels Without Descriptions`,
      'Undocumented custom labels cannot be audited for purpose or owner. Developers maintaining translations or label references have no context for what each label is used for.',
      'Add a description to every custom label explaining its purpose and where it is used.',
      { records: automation.customLabelsNoDesc.map((l: any) => ({ name: l.Name })) }
    ));
  }

  // Email deliverability not set to All Email
  if (automation.emailDeliverabilityLevel && automation.emailDeliverabilityLevel !== 'All') {
    items.push(createDebtItem('configuration', 'high',
      `Email Deliverability Set to "${automation.emailDeliverabilityLevel === 'None' ? 'No Email' : automation.emailDeliverabilityLevel}" — Emails Not Sending`,
      'Email deliverability is not set to "All Email". Emails triggered by workflows, flows, approval processes, and case notifications will be silently suppressed, causing missed communications.',
      'Go to Setup → Deliverability and set the Access Level to "All Email". This is required for any production org sending automated emails.',
      { detail: `Current setting: ${automation.emailDeliverabilityLevel}` }
    ));
  }

  // DKIM signing not configured
  if ((automation.emailDomainKeys || []).length === 0) {
    items.push(createDebtItem('configuration', 'medium',
      'DKIM Email Signing Not Configured',
      'No DKIM (DomainKeys Identified Mail) signing keys are configured. Without DKIM, outbound emails from Salesforce are more likely to be flagged as spam or spoofed by receiving mail servers.',
      'Go to Setup → DKIM Keys and create a DKIM key for each sending domain. Publish the DNS TXT records provided by Salesforce to your DNS provider.',
      {}
    ));
  }

  // Open Outbound Change Sets
  if ((automation.openChangeSets || []).length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${automation.openChangeSets.length} Outbound Change Set${automation.openChangeSets.length !== 1 ? 's' : ''} in Open State`,
      'Open outbound change sets represent in-progress manual deployments. Relying on change sets for deployments is a governance risk — changes lack automated testing, peer review, and audit trail that CI/CD pipelines provide.',
      'Review and close or deploy open change sets. Consider adopting a CI/CD pipeline with SFDX and scratch orgs to replace manual change set deployments.',
      { records: automation.openChangeSets.map((cs: any) => ({ name: cs.Name })) }
    ));
  }

  // Validation rule formulas approaching 3,900-char compiled size limit
  // ErrorConditionFormula is raw text — estimated compiled size accounts for cross-object refs and nested IF/CASE.
  const longVrFormulas = (validationRules.validationRules || []).filter((r: any) => {
    const formula = r.ErrorConditionFormula || '';
    return formula.length > 0 && estimateCompiledFormulaLength(formula) > 3200;
  });
  if (longVrFormulas.length > 0) {
    const critical = longVrFormulas.filter((r: any) => estimateCompiledFormulaLength(r.ErrorConditionFormula || '') > 3600);
    const sev = critical.length > 0 ? 'high' : 'medium';
    items.push(createDebtItem('configuration', sev,
      `${longVrFormulas.length} Validation Rule Formula${longVrFormulas.length !== 1 ? 's' : ''} Approaching 3,900-Character Compiled Limit`,
      `Salesforce enforces a 3,900-character compiled-size limit on validation rule formulas. ${longVrFormulas.length} rule${longVrFormulas.length !== 1 ? 's have' : ' has'} an estimated compiled size above 3,200 characters (estimated from raw formula length plus cross-object reference and nested logic overhead). Formulas that exceed the limit cannot be saved — any future edit will fail until the formula is shortened.`,
      'Review each flagged formula. Split complex logic into helper fields, replace multi-hop cross-object references with formula fields on the related object, or consolidate nested IF/CASE branches. The compiled size is visible in the formula editor in Setup.',
      { records: longVrFormulas.slice(0, 30).map((r: any) => ({
          name: r.ValidationName || r.EntityDefinitionId,
          detail: `~${estimateCompiledFormulaLength(r.ErrorConditionFormula || '').toLocaleString()} estimated compiled chars (raw: ${(r.ErrorConditionFormula || '').length.toLocaleString()})`
        })) }
    ));
  }

  // Inactive Validation Rules — disabled rules left after migrations
  const inactiveValidationRules = (automation as any).inactiveValidationRules || [];
  if (inactiveValidationRules.length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${inactiveValidationRules.length} Inactive Validation Rule${inactiveValidationRules.length !== 1 ? 's' : ''}`,
      `${inactiveValidationRules.length} validation rule${inactiveValidationRules.length !== 1 ? 's are' : ' is'} deployed but disabled. Rules are commonly disabled during data migrations and left inactive, creating dead configuration that obscures the org's true data quality controls.`,
      'Review each inactive validation rule. Re-activate rules that should be enforced. Delete rules that are permanently obsolete to reduce configuration noise.',
      { records: inactiveValidationRules.map((r: any) => ({ name: r.ValidationName, detail: r.EntityDefinition?.QualifiedApiName || 'Unknown object' })) }
    ));
  }

  // Inactive Workflow Rules — legacy automation that is disabled
  const inactiveWorkflowRules = (automation as any).inactiveWorkflowRules || [];
  if (inactiveWorkflowRules.length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${inactiveWorkflowRules.length} Inactive Workflow Rule${inactiveWorkflowRules.length !== 1 ? 's' : ''}`,
      `${inactiveWorkflowRules.length} workflow rule${inactiveWorkflowRules.length !== 1 ? 's are' : ' is'} inactive. As Salesforce retires Workflow Rules in favor of Flow, inactive workflow rules represent dead automation that should be either migrated to Flow or deleted.`,
      'Audit inactive workflow rules. Migrate any that represent needed business logic to Flow. Delete those that are obsolete.',
      { records: inactiveWorkflowRules.map((r: any) => ({ name: r.Name, detail: r.TableEnumOrId || 'Unknown object' })) }
    ));
  }

  // Inactive Assignment Rules — abandoned routing logic
  const inactiveAssignmentRules = (automation as any).inactiveAssignmentRules || [];
  if (inactiveAssignmentRules.length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${inactiveAssignmentRules.length} Inactive Assignment Rule${inactiveAssignmentRules.length !== 1 ? 's' : ''}`,
      `${inactiveAssignmentRules.length} assignment rule${inactiveAssignmentRules.length !== 1 ? 's are' : ' is'} inactive. Inactive assignment rules represent abandoned routing logic that adds confusion during audits and may mask gaps in the current active routing configuration.`,
      'Review inactive assignment rules. Delete those that are no longer relevant. Document why active rules were changed if history context is needed.',
      { records: inactiveAssignmentRules.map((r: any) => ({ name: r.Name, detail: r.SobjectType || 'Unknown object' })) }
    ));
  }

  // Inactive Approval Processes — abandoned business logic
  const inactiveApprovalProcesses = (automation as any).inactiveApprovalProcesses || [];
  if (inactiveApprovalProcesses.length > 0) {
    items.push(createDebtItem('configuration', 'low',
      `${inactiveApprovalProcesses.length} Inactive Approval Process${inactiveApprovalProcesses.length !== 1 ? 'es' : ''}`,
      `${inactiveApprovalProcesses.length} approval process${inactiveApprovalProcesses.length !== 1 ? 'es are' : ' is'} inactive. Inactive approval processes represent abandoned business logic and add noise to the automation inventory, making it harder to understand the org's active governance controls.`,
      'Review inactive approval processes. Delete those that are permanently retired. Document those kept for audit trail purposes.',
      { records: inactiveApprovalProcesses.map((r: any) => ({ name: r.Name, detail: 'Inactive approval process' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Configuration',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessCodeQuality(apex: ApexData): CategoryScore {
  const items: DebtItem[] = [];

  // Check for triggers without handler pattern
  const triggersWithLogic = apex.triggers.filter((trigger: any) => {
    const body = trigger.Body || '';
    const lines = body.split('\n').filter((l: string) => l.trim() && !l.trim().startsWith('//'));
    return lines.length > 10;
  });
  if (triggersWithLogic.length > 0) {
    items.push(createDebtItem(
      'code',
      'high',
      `${triggersWithLogic.length} Triggers with Business Logic`,
      'Triggers should delegate to handler classes. Logic in triggers is hard to test and maintain.',
      'Refactor triggers to call handler/service classes. Adopt a trigger framework.',
      { records: triggersWithLogic.map((t:any) => ({ name: t.Name, detail: `${t.TableEnumOrId || ''}` })) }
    ));
  }

  // Check for outdated API versions
  const outdatedClasses = apex.classes.filter((c: any) => c.ApiVersion < 55);
  const outdatedTriggers = apex.triggers.filter((t: any) => t.ApiVersion < 55);
  const totalOutdated = outdatedClasses.length + outdatedTriggers.length;
  if (totalOutdated > 0) {
    items.push(createDebtItem(
      'code',
      'medium',
      `${totalOutdated} Components on Outdated API Versions`,
      'Components on old API versions may miss security patches and new platform features.',
      'Update API versions incrementally, testing each batch. Prioritize security-sensitive code.',
      { records: [...outdatedClasses.map((c:any) => ({ name: c.Name, detail: `Class · API v${c.ApiVersion}` })), ...outdatedTriggers.map((t:any) => ({ name: t.Name, detail: `Trigger · API v${t.ApiVersion}` }))] }
    ));
  }

  // Check for SOQL in loops (basic pattern detection)
  // Use [\s\S]{0,300} for the loop header to handle C-style for loops with method calls
  // in the condition (e.g. for (Integer i = 0; i < list.size(); i++)) where [^)]* would
  // stop prematurely at the first closing paren inside list.size().
  const soqlInLoops = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    const forLoopPattern = /for\s*\([\s\S]{0,300}?\)\s*\{[\s\S]{0,300}?\[SELECT/gi;
    const whileLoopPattern = /while\s*\([\s\S]{0,200}?\)\s*\{[\s\S]{0,300}?\[SELECT/gi;
    return forLoopPattern.test(body) || whileLoopPattern.test(body);
  });
  if (soqlInLoops.length > 0) {
    items.push(createDebtItem(
      'code',
      'critical',
      `${soqlInLoops.length} Classes with SOQL in Loops`,
      'SOQL queries inside loops cause governor limit exceptions in bulk operations.',
      'Move queries outside loops. Use collections and maps for bulk-safe patterns.',
      { records: soqlInLoops.map((c:any) => ({ name: c.Name })) }
    ));
  }

  // Check for hardcoded IDs — Salesforce IDs are 15 or 18 chars, alphanumeric only (no underscores),
  // and must not be part of a longer identifier. Require the string to start with a digit since
  // all standard Salesforce key prefixes (001, 003, 005, 006, 00Q, etc.) begin with a digit.
  // This prevents false positives from constants, hash values, or arbitrary string literals.
  const hardcodedIds = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    const idPattern15 = /(?:=\s*|,\s*|\(\s*)['"]\d[a-zA-Z0-9]{14}['"]/g;
    const idPattern18 = /(?:=\s*|,\s*|\(\s*)['"]\d[a-zA-Z0-9]{17}['"]/g;
    const candidates = [...(body.match(idPattern15) || []), ...(body.match(idPattern18) || [])];
    // Filter out obviously fake mock IDs — real IDs won't have 6+ consecutive identical chars
    const realIds = candidates.filter(s => !/(.)\1{5,}/.test(s));
    return realIds.length > 0;
  });
  if (hardcodedIds.length > 0) {
    items.push(createDebtItem(
      'code',
      'high',
      `${hardcodedIds.length} Classes with Hardcoded IDs`,
      'Hardcoded Salesforce IDs break when deploying between environments.',
      'Use Custom Metadata Types, Custom Settings, or Custom Labels instead of hardcoded IDs.',
      { records: hardcodedIds.map((c:any) => ({ name: c.Name })) }
    ));
  }

  // Check for empty catch blocks (swallowed exceptions)
  const emptyCatch = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /catch\s*\([^)]*\)\s*\{\s*(?:\/\/[^\n]*)?\s*\}/g.test(body);
  });
  if (emptyCatch.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${emptyCatch.length} Classes with Empty catch Blocks`,
      'Empty catch blocks silently swallow exceptions, hiding errors from logs and making debugging impossible. This is a PMD static analysis violation.',
      'Add meaningful error handling in every catch block. At minimum log the exception with System.debug or a logging framework. Never leave catch blocks empty.',
      { records: emptyCatch.map((c: any) => ({ name: c.Name, detail: 'Empty catch block — exceptions silently swallowed' })) }
    ));
  }

  // DML operations in loops: use brace-balanced matching so DML in a separate
  // method after the loop does not count as a false positive.
  function hasDmlInLoopPerMethod(body: string): boolean {
    const loopRe = /\b(?:for|while)\b/g;
    let m: RegExpExecArray | null;
    while ((m = loopRe.exec(body)) !== null) {
      let pos = m.index + m[0].length;
      while (pos < body.length && /\s/.test(body[pos])) pos++;
      if (body[pos] === '(') {
        let pdepth = 1; pos++;
        while (pdepth > 0 && pos < body.length) {
          if (body[pos] === '(') pdepth++;
          else if (body[pos] === ')') pdepth--;
          pos++;
        }
      }
      while (pos < body.length && /\s/.test(body[pos])) pos++;
      if (pos >= body.length || body[pos] !== '{') continue;
      let depth = 1; const loopStart = pos + 1; pos++;
      while (depth > 0 && pos < body.length) {
        if (body[pos] === '{') depth++;
        else if (body[pos] === '}') depth--;
        pos++;
      }
      if (/\b(insert|update|delete|upsert|merge)\b/i.test(body.slice(loopStart, pos - 1))) return true;
    }
    return false;
  }
  const dmlInLoops = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return hasDmlInLoopPerMethod(body);
  });
  if (dmlInLoops.length > 0) {
    items.push(createDebtItem(
      'code', 'critical',
      `${dmlInLoops.length} Classes with DML Operations in Loops`,
      'DML statements (insert, update, delete, upsert, merge) inside loops hit governor limits in bulk operations. Each iteration counts against the 150 DML statements per transaction limit.',
      'Collect records into a List before the loop and perform a single bulk DML after. Use Database.insert/update with allOrNone=false for partial success handling.',
      { records: dmlInLoops.map((c: any) => ({ name: c.Name, detail: 'DML in loop — governor limit risk' })) }
    ));
  }

  // Schema.getGlobalDescribe() — expensive schema lookup (single call); CQ-44 will catch multi-call classes separately
  const schemaLookups = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    const callCount = (body.match(/Schema\.getGlobalDescribe\s*\(\s*\)|Schema\.describeSObjects\s*\(/gi) || []).length;
    return callCount === 1;
  });
  const schemaLookupsIds = new Set(schemaLookups.map((c: any) => c.Id));
  if (schemaLookups.length > 0) {
    items.push(createDebtItem(
      'code', 'medium',
      `${schemaLookups.length} Classes Use Schema.getGlobalDescribe()`,
      'Schema.getGlobalDescribe() loads all object metadata in the org into memory on every call. It is one of the most expensive Apex operations and causes severe performance degradation at scale.',
      'Cache the result in a static variable or use Schema.describeSObjects() for targeted lookups. Prefer Token-based describe calls (SObjectType.Account.getDescribe()) where possible.',
      { records: schemaLookups.map((c: any) => ({ name: c.Name, detail: 'Schema.getGlobalDescribe() — expensive mass schema lookup' })) }
    ));
  }

  // Classes without with sharing / inherited sharing
  const noSharing = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    // Skip interfaces, test classes, and @isTest
    if (/@isTest\b/i.test(body)) return false;
    if (/\binterface\b/i.test(body)) return false;
    // Check the outer class declaration line only (first occurrence of `class <Name>`)
    // Inner classes inherit from the outer class and don't need their own sharing keyword
    const outerClassLine = body.match(/^[\s\S]*?\bclass\s+\w+/i)?.[0] || '';
    return /\bclass\b/i.test(outerClassLine) &&
      !/\bwith\s+sharing\b/i.test(outerClassLine) &&
      !/\binherited\s+sharing\b/i.test(outerClassLine) &&
      !/\bwithout\s+sharing\b/i.test(outerClassLine);
  });
  if (noSharing.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${noSharing.length} Apex Classes Without a Sharing Declaration`,
      'Classes without with sharing, without sharing, or inherited sharing run in the default system context, potentially exposing records the running user should not see. This is a sharing enforcement gap (UseWithSharingOnDatabaseOperation).',
      'Add with sharing to all classes that perform database operations unless there is a documented business reason to escalate privileges. Use inherited sharing for utility classes called from both sharing contexts.',
      { records: noSharing.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'No sharing declaration — defaults to system context' })) }
    ));
  }

  // System.setPassword() — AppExchange security violation
  const setPasswordClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /System\.setPassword\s*\(/gi.test(body);
  });
  if (setPasswordClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'critical',
      `${setPasswordClasses.length} Classes Use System.setPassword()`,
      'System.setPassword() is flagged by Salesforce AppExchange security review as a high-risk method. It can be exploited to change user passwords programmatically, bypassing normal authentication controls.',
      'Remove all System.setPassword() calls. Use standard Salesforce password reset flows or the Auth.setPasswordPolicy API where password management is legitimately required.',
      { records: setPasswordClasses.map((c: any) => ({ name: c.Name, detail: 'System.setPassword() — AppExchange security violation' })) }
    ));
  }

  // UserInfo.getSessionId() — session ID exposure risk
  const sessionIdClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /UserInfo\.getSessionId\s*\(\s*\)/gi.test(body);
  });
  if (sessionIdClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${sessionIdClasses.length} Classes Access UserInfo.getSessionId()`,
      'Accessing session IDs in Apex and passing them to external systems or storing them is a security risk. Session IDs in Outbound Messages were retired in February 2026. This pattern is flagged by AppExchange security review.',
      'Replace session ID usage with OAuth Named Credentials for external callouts. Do not pass session IDs to Visualforce, LWC, or external endpoints.',
      { records: sessionIdClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'UserInfo.getSessionId() — session ID exposure, retired pattern' })) }
    ));
  }


  // SOAP login() usage — retired Spring '26 default, hard retirement Summer '27
  const soapLoginClasses = (apex.soapLoginApex || []);
  if (soapLoginClasses.length > 0) {
    items.push(createDebtItem(
      'code',
      'medium',
      `${soapLoginClasses.length} Apex Class${soapLoginClasses.length !== 1 ? 'es' : ''} May Use Legacy SOAP login()`,
      `The SOAP API login() method is disabled by default for new orgs in Spring '26 and fully retired in Summer '27. ${soapLoginClasses.length} Apex class${soapLoginClasses.length !== 1 ? 'es' : ''} with login/SOAP-related names found.`,
      'Replace SOAP login() authentication with OAuth 2.0 flows using Named Credentials and Connected Apps or External Client Apps.',
      { records: soapLoginClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'SOAP login() retired Spring \'26 (default); hard retirement Summer \'27' })) }
    ));
  }

  // My Domain enforcement — login.salesforce.com hardcoded in class names (Spring '26)
  const hardcodedLoginClasses = (apex.hardcodedLoginUrls || []);
  if (hardcodedLoginClasses.length > 0) {
    items.push(createDebtItem(
      'code',
      'high',
      `${hardcodedLoginClasses.length} Apex Class${hardcodedLoginClasses.length !== 1 ? 'es' : ''} May Reference Hardcoded Login URLs`,
      `My Domain login URL enforcement was applied to production orgs in Spring '26. Classes referencing login.salesforce.com or test.salesforce.com directly are non-compliant.`,
      'Update all Apex, integrations, and configurations to use the org\'s My Domain URL instead of login.salesforce.com or test.salesforce.com.',
      { records: hardcodedLoginClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'Possible hardcoded login URL — My Domain enforcement active since Spring \'26' })) }
    ));
  }

  // Dynamic SOQL with string concatenation — SOQL injection risk
  const soqlInjectionRisk = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const hasConcatenation = /Database\.(query|queryWithBinds)\s*\(\s*['"][^'"]*'\s*\+/gi.test(body) ||
                             /\[SELECT[\s\S]{0,200}'\s*\+/gi.test(body);
    if (!hasConcatenation) return false;
    // Exclude classes that use String.escapeSingleQuotes() near the concatenation — properly sanitized
    if (/String\.escapeSingleQuotes\s*\(/i.test(body)) return false;
    return true;
  });
  if (soqlInjectionRisk.length > 0) {
    items.push(createDebtItem(
      'code', 'critical',
      `${soqlInjectionRisk.length} Classes May Have SOQL Injection Vulnerabilities`,
      'Dynamic SOQL built by concatenating user-controlled strings is vulnerable to SOQL injection attacks. Attackers can exfiltrate or modify data beyond their intended access.',
      'Use String.escapeSingleQuotes() on all user input before including in dynamic SOQL. Prefer bind variables (:variable) or Database.queryWithBinds() for parameterized queries.',
      { records: soqlInjectionRisk.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'Dynamic SOQL string concatenation — SOQL injection risk' })) }
    ));
  }

  // @future methods with DML after callout pattern — track IDs to avoid double-counting with CQ-24
  const futureDmlAfterCallout = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /@future\s*\(\s*callout\s*=\s*true/gi.test(body) &&
           /\b(insert|update|delete|upsert)\b/gi.test(body);
  });
  const futureDmlIds = new Set(futureDmlAfterCallout.map((c: any) => c.Id));
  if (futureDmlAfterCallout.length > 0) {
    items.push(createDebtItem(
      'code', 'medium',
      `${futureDmlAfterCallout.length} @future(callout=true) Methods Also Perform DML`,
      '@future methods with callout=true that also execute DML run callouts and DML in the same async context. If the callout fails, the DML may still commit — leaving data in an inconsistent state. This pattern also consumes both callout and DML transaction limits.',
      'Separate callout logic from DML logic. Use a Queueable chain: one Queueable for the callout, chaining to a second Queueable for the DML based on the callout response.',
      { records: futureDmlAfterCallout.slice(0, 30).map((c: any) => ({ name: c.Name, detail: '@future(callout=true) + DML — inconsistent state risk' })) }
    ));
  }

  // Weak crypto — MD5 or SHA-1 usage
  // generateDigest() algorithm names: MD5, SHA1, SHA-256, SHA-384, SHA-512
  // generateHMAC() algorithm names:  hmacMD5, hmacSHA1, hmacSHA256, hmacSHA512
  const weakCrypto = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /Crypto\.generateDigest\s*\(\s*['"]MD5['"]/gi.test(body) ||
           /Crypto\.generateDigest\s*\(\s*['"]SHA1['"]/gi.test(body) ||
           /Crypto\.generateHMAC\s*\(\s*['"]hmacMD5['"]/gi.test(body) ||
           /Crypto\.generateHMAC\s*\(\s*['"]hmacSHA1['"]/gi.test(body);
  });
  if (weakCrypto.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${weakCrypto.length} Classes Use Weak Cryptographic Algorithms (MD5 / SHA-1)`,
      'MD5 and SHA-1 are cryptographically broken hash algorithms. Salesforce AppExchange security review flags MD5/SHA-1 usage. These algorithms are vulnerable to collision attacks and should not be used for any security-sensitive purpose.',
      'Replace MD5 and SHA-1 with SHA-256 or SHA-512. Update Crypto.generateDigest() calls to use \'SHA-256\' as the algorithm parameter.',
      { records: weakCrypto.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'MD5/SHA-1 usage — weak cryptography, AppExchange security violation' })) }
    ));
  }

  // @IsTest(SeeAllData=true) — access to real org data in tests
  const seeAllDataClasses = apex.seeAllDataClasses || [];
  if (seeAllDataClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${seeAllDataClasses.length} Test Class${seeAllDataClasses.length !== 1 ? 'es' : ''} Use @IsTest(SeeAllData=true)`,
      '@IsTest(SeeAllData=true) gives tests access to all production data, making tests environment-dependent and fragile. Tests passing in sandbox fail in production when data differs. This is a PMD rule violation.',
      'Remove SeeAllData=true from all test classes. Create explicit test data using @TestSetup or data factory classes. Use Test.loadData() for complex seed data.',
      { records: seeAllDataClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'SeeAllData=true — test accesses real org data' })) }
    ));
  }

  // Test classes with no assert statements
  const noAssertClasses = apex.noAssertClasses || [];
  if (noAssertClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${noAssertClasses.length} Test Class${noAssertClasses.length !== 1 ? 'es' : ''} Have No Assert Statements`,
      'Test classes without System.assert(), System.assertEquals(), or Assert.* calls provide no actual verification — they only exercise code paths for coverage numbers but never confirm correct behavior. This is a PMD rule (ApexUnitTestClassShouldHaveAsserts) violation.',
      'Add at minimum one meaningful assert per test method. Test the actual output values, not just that no exception was thrown.',
      { records: noAssertClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'No assert statements — coverage-only test, no verification' })) }
    ));
  }

  // Test classes missing Test.startTest() / Test.stopTest()
  const noStartStopClasses = apex.noStartStopTestClasses || [];
  if (noStartStopClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'medium',
      `${noStartStopClasses.length} Test Class${noStartStopClasses.length !== 1 ? 'es' : ''} Missing Test.startTest() / Test.stopTest()`,
      'Test classes without Test.startTest() / Test.stopTest() do not reset governor limits between test setup and the code under test. Async operations (future methods, queueable) may not execute properly without stopTest().',
      'Wrap the code under test in Test.startTest() and Test.stopTest() in every test method. This ensures fresh governor limit counts and forces async execution to complete.',
      { records: noStartStopClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'No Test.startTest()/stopTest() — governor limits not reset' })) }
    ));
  }

  // Test classes inserting data without @TestSetup
  const noTestSetupClasses = apex.noTestSetupClasses || [];
  if (noTestSetupClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'low',
      `${noTestSetupClasses.length} Test Class${noTestSetupClasses.length !== 1 ? 'es' : ''} Insert Data Without @TestSetup`,
      'Test classes that insert records in each test method repeat expensive DML on every test run. @TestSetup creates test data once and rolls back between methods, significantly reducing test execution time.',
      'Consolidate shared test data creation into a @TestSetup method. This reduces test runtime and standardizes test data across all methods in the class.',
      { records: noTestSetupClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Data insertion without @TestSetup — repeated DML per test method' })) }
    ));
  }

  // CQ-22: Global modifier (AvoidGlobalModifier)
  const globalClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    // Strip single-line comments before testing to avoid matching "// global class Foo"
    const bodyNoComments = body.replace(/\/\/[^\n]*/g, '');
    return /\bglobal\s+(class|interface|enum|abstract|virtual|override|static|void|String|Integer|Boolean|List|Map|Set|Id)\b/gi.test(bodyNoComments);
  });
  if (globalClasses.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${globalClasses.length} Apex Classes Use the global Access Modifier`,
      'The global access modifier exposes classes and methods as a permanent public API. Once deployed as global, these signatures can never be changed or removed — they create irreversible technical debt. This is flagged by Salesforce Code Analyzer (PMD: AvoidGlobalModifier) and AppExchange security review.',
      'Replace global with public. Reserve global only for classes intentionally exposed as a Salesforce managed package API or for classes that implement global interfaces (e.g., Auth.RegistrationHandler). Audit each global class for actual external consumers.',
      { records: globalClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'global modifier — permanent API surface, cannot be changed or removed' })) }
    ));
  }

  // CQ-23: Queueable without Finalizer (QueueableWithoutFinalizer)
  const queueableNoFinalizer = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /implements\s+[^{]*\bQueueable\b/i.test(body) && !/System\.attachFinalizer\s*\(/i.test(body);
  });
  if (queueableNoFinalizer.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${queueableNoFinalizer.length} Queueable Apex Classes Without a Finalizer`,
      'Queueable classes that do not attach a Finalizer have no mechanism for handling asynchronous failures. If a Queueable job fails after being dequeued, there is no way to detect the failure, retry the job, or trigger compensating actions. This is flagged by Salesforce Code Analyzer (PMD: QueueableWithoutFinalizer).',
      'Implement the Finalizer interface and attach it via System.attachFinalizer(finalizer) in the execute() method. Use the Finalizer to log failures, trigger retry logic, or send alerts when a Queueable job fails.',
      { records: queueableNoFinalizer.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'Queueable without Finalizer — async failures are silent' })) }
    ));
  }

  // CQ-24: @future annotation (AvoidFutureAnnotation) — exclude classes already flagged by CQ-17 to avoid double-count
  const futureClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    if (futureDmlIds.has(c.Id)) return false;
    return /@future\b/i.test(body);
  });
  if (futureClasses.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${futureClasses.length} Apex Classes Use the @future Annotation`,
      '@future methods cannot be monitored, chained, cancelled, or tracked in the async queue. They are limited to 50 invocations per transaction and do not support passing sObject arguments. This is flagged by Salesforce Code Analyzer (PMD: AvoidFutureAnnotation). Queueable is the supported modern replacement.',
      'Replace @future methods with Queueable classes. Queueable supports chaining, monitoring via AsyncApexJob, richer parameter types, and attaching a Finalizer for error handling.',
      { records: futureClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: '@future — cannot chain, monitor, or cancel; use Queueable instead' })) }
    ));
  }

  // CQ-25: DML in constructors/initializers (ApexCSRF)
  // Only flag when a public method whose name matches the class name (i.e. an actual constructor) contains DML.
  const dmlInConstructor = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const name = c.Name || '';
    // Build a regex that requires the method name to exactly match the class name
    const ctorPattern = new RegExp(
      `public\\s+${name}\\s*\\([^)]{0,200}\\)\\s*\\{[\\s\\S]{0,2000}?\\b(insert|update|delete|upsert|merge)\\b`,
      'i'
    );
    return ctorPattern.test(body);
  });
  if (dmlInConstructor.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${dmlInConstructor.length} Apex Classes Perform DML in Constructors`,
      'DML operations in Apex constructors execute automatically when a class is instantiated — including on page load in Visualforce controllers. This can cause unintended data mutations without explicit user action, mirroring a CSRF vulnerability. This is flagged by Salesforce Code Analyzer (PMD: ApexCSRF).',
      'Move DML operations out of constructors into explicitly invoked action methods. For Visualforce controllers, use action methods triggered by user interaction (e.g., a button click).',
      { records: dmlInConstructor.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'DML in constructor — unintended side effect on instantiation' })) }
    ));
  }

  // CQ-26: addError with escape=false (ApexXSSFromEscapeFalse)
  const addErrorEscapeFalse = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /\.addError\s*\([^)]*,\s*false\s*\)/gi.test(body);
  });
  if (addErrorEscapeFalse.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${addErrorEscapeFalse.length} Apex Classes Call addError() with escape=false`,
      'addError(message, false) disables HTML escaping on the error message rendered to the user. If the message contains any user-controlled or externally-sourced data, this creates a stored Cross-Site Scripting (XSS) vulnerability. This is flagged by Salesforce Code Analyzer (PMD: ApexXSSFromEscapeFalse).',
      'Remove the second parameter or change it to true to enable HTML escaping: record.addError(message) or record.addError(message, true). Never pass user-controlled data into addError() without escaping.',
      { records: addErrorEscapeFalse.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'addError(msg, false) — XSS risk, HTML escaping disabled' })) }
    ));
  }

  // CQ-27: HTTP (not HTTPS) callouts (ApexInsecureEndpoint)
  const insecureEndpoints = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /['"]http:\/\/(?!localhost)/gi.test(body);
  });
  if (insecureEndpoints.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${insecureEndpoints.length} Apex Classes May Use Insecure HTTP Callout Endpoints`,
      'HTTP (non-TLS) callout endpoints transmit data in plaintext, exposing credentials and payload data to interception. Salesforce Remote Site Settings now require HTTPS. This is flagged by Salesforce Code Analyzer (PMD: ApexInsecureEndpoint).',
      'Replace all http:// endpoint URLs with https:// equivalents. Update corresponding Remote Site Settings to use HTTPS. Use Named Credentials to manage endpoint URLs and avoid hardcoding.',
      { records: insecureEndpoints.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'http:// callout endpoint — unencrypted transmission' })) }
    ));
  }

  // CQ-28: System.debug in production code (PMD: AvoidDebugStatements) — track IDs to avoid double-count with CQ-46
  const debugClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /\bSystem\.debug\s*\(/gi.test(body);
  });
  if (debugClasses.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${debugClasses.length} Apex Classes Contain System.debug Statements`,
      'System.debug calls consume CPU time on every transaction even when no debug log is active. In high-volume orgs, excessive debug statements are a measurable contributor to governor limit CPU consumption. This is flagged by Salesforce Code Analyzer (PMD: AvoidDebugStatements).',
      'Remove System.debug calls from production code. Replace critical diagnostic logging with a structured logging framework (e.g., a custom Logger class that respects a logging level Custom Setting) so debug output can be toggled without code changes.',
      { records: debugClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'System.debug — CPU overhead on every transaction' })) }
    ));
  }

  // CQ-29: SOQL without WHERE clause or LIMIT (PMD: AvoidNonRestrictiveQueries)
  const nonRestrictiveSOQL = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const soqlBlocks = body.match(/\[SELECT\b[\s\S]*?\]/gi) || [];
    return soqlBlocks.some((q: string) =>
      !/\bWHERE\b/i.test(q) && !/\bLIMIT\b/i.test(q)
    );
  });
  if (nonRestrictiveSOQL.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${nonRestrictiveSOQL.length} Apex Classes Have SOQL Queries Without WHERE or LIMIT`,
      'SOQL queries without a WHERE clause or LIMIT can scan entire object tables. In small sandboxes these work fine but cause governor limit errors (50,000 row query limit) in production orgs with large data volumes. This is flagged by Salesforce Code Analyzer (PMD: AvoidNonRestrictiveQueries).',
      'Add WHERE conditions to filter to the relevant record set, or add LIMIT clauses where a full scan is intentional. For bulk operations, use batch Apex with appropriate query scope.',
      { records: nonRestrictiveSOQL.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'SOQL without WHERE or LIMIT — full table scan risk at scale' })) }
    ));
  }

  // CQ-30: ApexBadCrypto — hardwired IVs/keys in Crypto calls
  const badCrypto = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /Crypto\.(encrypt|decrypt|generateMac|sign|verify)\s*\([^)]*['"][A-Za-z0-9+/=]{8,}['"]/gi.test(body);
  });
  if (badCrypto.length > 0) {
    items.push(createDebtItem('code', 'critical',
      `${badCrypto.length} Classes May Use Hardwired IVs or Keys in Crypto Calls`,
      'Using hardwired or static IVs and keys in Crypto.encrypt/decrypt/generateMac calls is a critical security vulnerability. Static keys can be extracted from source code and static IVs make encryption deterministic, defeating its purpose. This is flagged by PMD (ApexBadCrypto).',
      'Generate random IVs using Crypto.generateAesKey() or Crypto.getRandomInteger(). Store encryption keys in Custom Settings or Named Credentials, never in code.',
      { records: badCrypto.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Possible hardwired IV or key in Crypto call — ApexBadCrypto' })) }
    ));
  }


  // CQ-32: ApexDangerousMethods
  const dangerousMethods = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /Database\.executeAnonymous\s*\(/gi.test(body);
  });
  if (dangerousMethods.length > 0) {
    items.push(createDebtItem('code', 'critical',
      `${dangerousMethods.length} Classes Call Dangerous Methods`,
      'Calls to methods flagged by PMD (ApexDangerousMethods) are considered high-risk by Salesforce AppExchange security review. Database.executeAnonymous() in particular can execute arbitrary Apex code dynamically.',
      'Remove dangerous method calls. Replace with standard Salesforce APIs. Review each class with your security team before deployment.',
      { records: dangerousMethods.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Dangerous method call — ApexDangerousMethods' })) }
    ));
  }

  // CQ-33: ApexOpenRedirect — redirects to user-controlled locations
  // Only flag PageReference built from URL/query-parameter sources, not from arbitrary Map.get() calls
  const openRedirects = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /new\s+PageReference\s*\(\s*ApexPages\.currentPage\(\)\.getParameters/gi.test(body) ||
           /new\s+PageReference\s*\(\s*params\.get\s*\(/gi.test(body) ||
           /new\s+PageReference\s*\(\s*parameters\.get\s*\(/gi.test(body);
  });
  if (openRedirects.length > 0) {
    items.push(createDebtItem('code', 'critical',
      `${openRedirects.length} Classes May Have Open Redirect Vulnerabilities`,
      'Apex classes that construct PageReference objects from user-controlled input allow attackers to redirect users to malicious sites after a legitimate Salesforce interaction. This is flagged by PMD (ApexOpenRedirect).',
      'Validate all redirect URLs against an allowlist of known-safe domains before constructing PageReference objects. Never pass user-supplied URL parameters directly to PageReference.',
      { records: openRedirects.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Possible open redirect — user-controlled PageReference' })) }
    ));
  }

  // CQ-34: ApexSuggestUsingNamedCred — hardcoded credentials in callouts
  const hardcodedCreds = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /req\.setHeader\s*\(\s*'Authorization'/gi.test(body) ||
           /'Authorization'\s*,\s*'Basic\s/gi.test(body) ||
           /'Authorization'\s*,\s*'Bearer\s/gi.test(body);
  });
  if (hardcodedCreds.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${hardcodedCreds.length} Classes May Have Hardcoded Credentials in HTTP Callouts`,
      'Setting Authorization headers with inline Basic or Bearer token values hardcodes credentials into Apex code. These can be extracted from source control or debug logs. This is flagged by PMD (ApexSuggestUsingNamedCred).',
      'Replace hardcoded Authorization headers with Named Credentials. Named Credentials store credentials securely and are never exposed in Apex source code or debug logs.',
      { records: hardcodedCreds.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Hardcoded Authorization header — use Named Credentials instead' })) }
    ));
  }

  // CQ-35: ApexXSSFromURLParam — URL params not escaped before use
  const xssUrlParam = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /ApexPages\.currentPage\(\)\.getParameters\(\)\.get\s*\(/gi.test(body) &&
           !/String\.escapeSingleQuotes|HTMLENCODE|JSINHTMLENCODE|URLENCODE/gi.test(body);
  });
  if (xssUrlParam.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${xssUrlParam.length} Classes May Use URL Parameters Without Escaping`,
      'Apex classes that read URL parameters and use them without escaping are vulnerable to Cross-Site Scripting (XSS). User-controlled values rendered in Visualforce or passed to addError() without escaping can inject malicious scripts. This is flagged by PMD (ApexXSSFromURLParam).',
      'Escape all URL parameter values before use. Use String.escapeSingleQuotes() for SOQL, HTMLENCODE() for Visualforce output, and JSINHTMLENCODE() for JavaScript contexts.',
      { records: xssUrlParam.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'URL parameter used without escaping — XSS risk' })) }
    ));
  }


  // CQ-37: ExcessiveParameterList
  const excessiveParams = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /\w+\s*\(\s*(\w[\w<>,[\] ]+\s+\w+\s*,\s*){5,}/gi.test(body);
  });
  if (excessiveParams.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${excessiveParams.length} Apex Classes Have Methods with Excessive Parameter Counts`,
      'Methods with 6 or more parameters are hard to call correctly and maintain. Long parameter lists often indicate a class has too many responsibilities or parameters should be grouped into a wrapper object. This is flagged by PMD (ExcessiveParameterList).',
      'Group related parameters into inner classes or wrapper objects. Consider the Builder pattern for complex object construction.',
      { records: excessiveParams.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Method with 6+ parameters — ExcessiveParameterList' })) }
    ));
  }

  // CQ-38: AvoidDeeplyNestedIfStmts — count max nesting depth by scanning for consecutive if blocks
  const deeplyNested = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    // Walk the source tracking depth: increment on `if (`, decrement on `}` (simplified but practical)
    let depth = 0, maxIfDepth = 0, currentIfDepth = 0;
    const tokens = body.match(/\bif\s*\(|[{}]/g) || [];
    for (const tok of tokens) {
      if (tok === '{') { depth++; }
      else if (tok === '}') { depth = Math.max(0, depth - 1); }
      else if (/^if/.test(tok)) { currentIfDepth = depth + 1; if (currentIfDepth > maxIfDepth) maxIfDepth = currentIfDepth; }
    }
    return maxIfDepth >= 4;
  });
  if (deeplyNested.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${deeplyNested.length} Apex Classes Have Deeply Nested If Statements`,
      'If statements nested 4 or more levels deep are extremely difficult to read and error-prone. Deep nesting is a strong signal that the logic needs refactoring. This is flagged by PMD (AvoidDeeplyNestedIfStmts).',
      'Flatten nested conditionals using early returns, guard clauses, or by extracting inner logic into private methods.',
      { records: deeplyNested.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'If statements nested 4+ levels deep' })) }
    ));
  }

  // CQ-39: InaccessibleAuraEnabledGetter
  const inaccessibleAura = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    return /@AuraEnabled\b/gi.test(body) &&
           /private\s+\w[\w<>[\] ]*\s+get\s*\{|protected\s+\w[\w<>[\] ]*\s+get\s*\{/gi.test(body);
  });
  if (inaccessibleAura.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${inaccessibleAura.length} Classes Have @AuraEnabled Properties with Inaccessible Getters`,
      '@AuraEnabled properties used by LWC or Aura components must have public getters. Private or protected getters on @AuraEnabled properties cause runtime errors when the component tries to read the property. This is flagged by PMD (InaccessibleAuraEnabledGetter).',
      'Change all @AuraEnabled property getters to public access. Review all @AuraEnabled annotations to ensure the full property declaration uses the correct access modifier.',
      { records: inaccessibleAura.slice(0, 30).map((c: any) => ({ name: c.Name, detail: '@AuraEnabled property with private/protected getter' })) }
    ));
  }

  // CQ-40: OverrideBothEqualsAndHashcode
  const equalsNoHashcode = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const hasEquals = /\bpublic\s+Boolean\s+equals\s*\(/gi.test(body);
    const hasHashCode = /\bpublic\s+Integer\s+hashCode\s*\(\s*\)/gi.test(body);
    return hasEquals !== hasHashCode;
  });
  if (equalsNoHashcode.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${equalsNoHashcode.length} Classes Override equals() Without hashCode() or Vice Versa`,
      'Classes that override equals() but not hashCode() (or vice versa) break the equals/hashCode contract. Objects used as Map keys or in Sets will behave incorrectly — equal objects may hash to different buckets, causing silent data loss. This is flagged by PMD (OverrideBothEqualsAndHashcode).',
      'Always override both equals() and hashCode() together. Implement hashCode() to return a consistent hash based on the same fields used in equals().',
      { records: equalsNoHashcode.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'equals() without hashCode() or vice versa — broken Map/Set contract' })) }
    ));
  }

  // CQ-41: TypeShadowsBuiltInNamespace
  const shadowsBuiltIn = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /\bclass\s+(String|Integer|Boolean|List|Map|Set|Date|DateTime|Decimal|Double|Id|Long|Object|Blob|Exception)\b/gi.test(body);
  });
  if (shadowsBuiltIn.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${shadowsBuiltIn.length} Classes Have Names That Shadow Built-In Apex Types`,
      'Declaring a class with the same name as a built-in Apex type (String, Integer, Boolean, etc.) causes name collisions that are difficult to diagnose. This is flagged by PMD (TypeShadowsBuiltInNamespace).',
      'Rename custom classes to avoid conflict with Salesforce built-in type names. Prefix custom utility classes with your org namespace or a descriptive qualifier.',
      { records: shadowsBuiltIn.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Class name shadows a built-in Apex type' })) }
    ));
  }

  // CQ-42: ApexNullPointerException (Graph Engine)
  const nullRisk = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const soqlSingle = (body.match(/(\w+)\s*=\s*\[SELECT[\s\S]*?LIMIT\s+1\s*\]/gi) || []);
    return soqlSingle.some((q: string) => {
      const varMatch = q.match(/^(\w+)\s*=/);
      if (!varMatch) return false;
      const varName = varMatch[1];
      // Accept != null, == null (early return guard), String.isBlank/isEmpty, Objects.isNull
      const nullCheck = new RegExp(
        `if\\s*\\(\\s*${varName}\\s*!=\\s*null` +
        `|if\\s*\\(\\s*null\\s*!=\\s*${varName}` +
        `|if\\s*\\(\\s*${varName}\\s*==\\s*null` +
        `|if\\s*\\(\\s*null\\s*==\\s*${varName}` +
        `|String\\.isBlank\\s*\\(\\s*${varName}` +
        `|String\\.isEmpty\\s*\\(\\s*${varName}` +
        `|Objects\\.isNull\\s*\\(\\s*${varName}`, 'gi');
      return !nullCheck.test(body);
    });
  });
  if (nullRisk.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${nullRisk.length} Classes May Dereference SOQL Results Without Null Checks`,
      'SOQL queries with LIMIT 1 return null when no record matches. Classes that use the result without null checking will throw NullPointerException at runtime. This is flagged by Salesforce Graph Engine (ApexNullPointerException).',
      'Add null checks after every SOQL query that may return no results: if (result != null) { ... }',
      { records: nullRisk.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'SOQL LIMIT 1 result used without null check' })) }
    ));
  }

  // CQ-43: MissingNullCheckOnSoqlVariable (Graph Engine)
  const soqlNullVar = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    const soqlWithVar = (body.match(/\[SELECT[\s\S]*?WHERE[\s\S]*?:\s*\w+[\s\S]*?\]/gi) || []);
    return soqlWithVar.some((q: string) => {
      const bindVars = (q.match(/:\s*(\w+)/g) || []);
      return bindVars.some((v: string) => {
        const varName = v.replace(/^:\s*/, '').trim();
        // Accept != null, == null (early return), String.isBlank/isEmpty, Objects.isNull
        const nullCheck = new RegExp(
          `if\\s*\\(\\s*${varName}\\s*!=\\s*null` +
          `|if\\s*\\(\\s*null\\s*!=\\s*${varName}` +
          `|if\\s*\\(\\s*${varName}\\s*==\\s*null` +
          `|if\\s*\\(\\s*null\\s*==\\s*${varName}` +
          `|String\\.isBlank\\s*\\(\\s*${varName}` +
          `|String\\.isEmpty\\s*\\(\\s*${varName}` +
          `|Objects\\.isNull\\s*\\(\\s*${varName}`, 'gi');
        return !nullCheck.test(body);
      });
    });
  });
  if (soqlNullVar.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${soqlNullVar.length} Classes Use SOQL Bind Variables Without Null Checks`,
      'SOQL queries that bind a null variable in a WHERE clause (WHERE Id = :nullVar) return all records instead of an empty list, causing a full table scan and potential governor limit violations. This is flagged by Salesforce Graph Engine (MissingNullCheckOnSoqlVariable).',
      'Add null checks for all variables used as SOQL bind variables before executing the query. Return early or substitute a safe default if the variable is null.',
      { records: soqlNullVar.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'SOQL bind variable without null check — full table scan risk' })) }
    ));
  }

  // CQ-44: AvoidMultipleMassSchemaLookups (Graph Engine) — excludes single-call classes already flagged by CQ-13
  const multiSchemaLookups = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    if (schemaLookupsIds.has(c.Id)) return false; // CQ-13 already flagged this single-call class
    const matches = (body.match(/Schema\.getGlobalDescribe\s*\(\s*\)|Schema\.describeSObjects\s*\(/gi) || []).length;
    return matches >= 2;
  });
  if (multiSchemaLookups.length > 0) {
    items.push(createDebtItem('code', 'high',
      `${multiSchemaLookups.length} Classes Call Mass Schema Lookups Multiple Times`,
      'Multiple calls to Schema.getGlobalDescribe() or Schema.describeSObjects() in a single class are flagged by Salesforce Graph Engine (AvoidMultipleMassSchemaLookups). These calls load all object metadata into memory — calling them more than once per execution path compounds the performance cost significantly.',
      'Cache the result in a static variable. Call Schema.getGlobalDescribe() or describeSObjects() once per transaction and reuse the cached result throughout.',
      { records: multiSchemaLookups.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Multiple mass schema lookups — AvoidMultipleMassSchemaLookups' })) }
    ));
  }

  // CQ-45: UnimplementedType (Graph Engine) — abstract classes/interfaces with no concrete subclass in org
  const abstractAndInterfaces = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    if (/\bglobal\b/gi.test(body)) return false; // global types may be implemented in managed packages
    return /\b(abstract\s+class|interface)\b/gi.test(body);
  });
  if (abstractAndInterfaces.length > 0) {
    // Build a set of all class names that extend or implement something
    const implementedNames = new Set<string>();
    for (const cls of (apex.classes || [])) {
      const body = cls.Body || '';
      let m;
      const re = /\b(?:extends|implements)\s+([\w]+)/gi;
      while ((m = re.exec(body)) !== null) {
        implementedNames.add(m[1].toLowerCase());
      }
    }
    const unimplementedTypes = abstractAndInterfaces.filter((c: any) =>
      !implementedNames.has(c.Name.toLowerCase())
    );
    if (unimplementedTypes.length > 0) {
      items.push(createDebtItem('code', 'medium',
        `${unimplementedTypes.length} Non-Global Abstract Classes or Interfaces With No Known Implementation`,
        'Abstract classes and interfaces with no concrete subclass or implementing class in the org may be dead code. Unused abstractions add maintenance overhead. This is flagged by Salesforce Graph Engine (UnimplementedType).',
        'Review each abstract class and interface to confirm it has at least one active implementation. Delete those that are unused.',
        { records: unimplementedTypes.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Abstract class or interface — no implementing class found in org' })) }
      ));
    }
  }

  // CQ-46 (DebugsShouldUseLoggingLevel) removed — CQ-28 already flags all System.debug() usage at medium severity.
  // Every class that would hit CQ-46 is already penalised under CQ-28; keeping both would double-deduct.

  // System.runAs() in non-test production code — privilege escalation
  const runAsInProduction = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /System\.runAs\s*\(/gi.test(body);
  });
  if (runAsInProduction.length > 0) {
    items.push(createDebtItem(
      'code', 'critical',
      `${runAsInProduction.length} Production Class${runAsInProduction.length !== 1 ? 'es' : ''} Use System.runAs()`,
      'System.runAs() is intended exclusively for test code to simulate different user contexts. In production code it bypasses the running user\'s sharing rules and profile permissions, creating a privilege escalation vulnerability.',
      'Remove System.runAs() from all non-test classes. Redesign any logic that requires user context switching to respect the running user\'s permissions natively.',
      { records: runAsInProduction.map((c: any) => ({ name: c.Name, detail: 'System.runAs() in production code — privilege escalation' })) }
    ));
  }

  // Schedulable classes with no try/catch in execute() — silent job failures
  // Scan only the execute() method body (next 2000 chars after signature) to avoid
  // false negatives where try/catch exists only in helper methods, not execute() itself.
  const schedulableNoCatch = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    if (!/implements\s+[\w,\s]*\bSchedulable\b/i.test(body)) return false;
    const execMatch = body.match(/\bexecute\s*\(\s*SchedulableContext/i);
    if (!execMatch) return false;
    const executeWindow = body.slice(execMatch.index!, execMatch.index! + 2000);
    return !/\btry\s*\{/i.test(executeWindow);
  });
  if (schedulableNoCatch.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${schedulableNoCatch.length} Schedulable Class${schedulableNoCatch.length !== 1 ? 'es' : ''} Without Try/Catch in execute()`,
      'Scheduled Apex jobs that throw unhandled exceptions fail silently. The scheduler marks the job as failed with no alert by default — errors appear only in Apex Jobs logs that few admins monitor.',
      'Wrap the execute() body in a try/catch block. At minimum log the exception with System.debug(LoggingLevel.ERROR, e.getMessage()). Consider sending an email notification or writing to a custom log object on failure.',
      { records: schedulableNoCatch.map((c: any) => ({ name: c.Name, detail: 'Schedulable.execute() without try/catch — failures are silent' })) }
    ));
  }

  // @TestVisible in production code — implementation coupling
  const testVisibleClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    return /@TestVisible\b/gi.test(body);
  });
  if (testVisibleClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'low',
      `${testVisibleClasses.length} Class${testVisibleClasses.length !== 1 ? 'es' : ''} Use @TestVisible`,
      '@TestVisible exposes private or protected members specifically for test access, creating tight coupling between tests and internal implementation. This makes refactoring harder — internal changes break tests even when public behavior is unchanged.',
      'Refactor tests to drive behavior through public APIs. If internal logic genuinely needs isolated testing, extract it into a public or package-private method on a dedicated class.',
      { records: testVisibleClasses.map((c: any) => ({ name: c.Name, detail: '@TestVisible — tests coupled to internal implementation' })) }
    ));
  }

  // JSON.deserializeUntyped — type safety risk
  const jsonDeserializeUntypedClasses = (apex as any).jsonDeserializeUntypedClasses || [];
  if (jsonDeserializeUntypedClasses.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${jsonDeserializeUntypedClasses.length} Apex Classes Use JSON.deserializeUntyped()`,
      'JSON.deserializeUntyped() returns an untyped Object that requires explicit casting. Missing casts cause runtime TypeExceptions. Typed deserialization (JSON.deserialize(body, MyClass.class)) catches schema mismatches at compile time.',
      'Replace JSON.deserializeUntyped() with JSON.deserialize(body, TypedClass.class) using a typed wrapper class that mirrors the expected JSON structure.',
      { records: jsonDeserializeUntypedClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'JSON.deserializeUntyped — untyped cast risk' })) }
    ));
  }

  // Type.forName — dynamic class instantiation security risk
  const typeForNameClasses = (apex as any).typeForNameClasses || [];
  if (typeForNameClasses.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${typeForNameClasses.length} Apex Classes Use Type.forName() — Dynamic Class Instantiation`,
      'Type.forName() dynamically resolves class names at runtime. If class names are derived from user-controlled input or external config, this enables arbitrary class instantiation. It also bypasses compile-time type checks and makes static analysis harder.',
      'Review all Type.forName() calls. If the class name comes from user input or external config, validate it against an explicit allowlist of permitted class names before instantiation.',
      { records: typeForNameClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: 'Type.forName() — dynamic dispatch, review class name source' })) }
    ));
  }

  // Inactive Apex Triggers — deployed but disabled, dead code
  const inactiveTriggers = (apex as any).inactiveTriggers || [];
  if (inactiveTriggers.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${inactiveTriggers.length} Inactive Apex Trigger${inactiveTriggers.length !== 1 ? 's' : ''}`,
      `${inactiveTriggers.length} trigger${inactiveTriggers.length !== 1 ? 's are' : ' is'} deployed but set to Inactive. Inactive triggers are typically disabled to suppress a bug and never re-enabled or deleted, leaving dead code in the org that misleads developers and adds maintenance overhead.`,
      'Review each inactive trigger. If the underlying bug is fixed, re-enable it. If the trigger is obsolete, delete it to reduce org clutter.',
      { records: inactiveTriggers.map((t: any) => ({ name: t.Name, detail: t.TableEnumOrId || 'Unknown object' })) }
    ));
  }

  // Inactive Apex Classes — deployed but disabled, dead code
  const inactiveClasses = (apex as any).inactiveClasses || [];
  if (inactiveClasses.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${inactiveClasses.length} Inactive Apex Class${inactiveClasses.length !== 1 ? 'es' : ''}`,
      `${inactiveClasses.length} Apex class${inactiveClasses.length !== 1 ? 'es are' : ' is'} deployed but set to Inactive. These classes cannot execute even if called, and represent dead code that should be removed or re-evaluated.`,
      'Review each inactive class. Delete those no longer needed. Re-enable any that were temporarily deactivated if the underlying issue is resolved.',
      { records: inactiveClasses.map((c: any) => ({ name: c.Name, detail: `API v${c.ApiVersion}` })) }
    ));
  }

  // ── Failed / stuck async Apex jobs ───────────────────────────────────────────
  const failedAsyncJobs: any[] = (apex as any).failedAsyncJobs || [];
  const stuckAsyncJobs: any[] = (apex as any).stuckAsyncJobs || [];
  if (failedAsyncJobs.length >= 1) {
    const failedSeverity = failedAsyncJobs.length >= 20 ? 'high' : failedAsyncJobs.length >= 6 ? 'medium' : 'low';
    const failedDesc = failedAsyncJobs.length >= 6
      ? 'Failed batch, future, queueable, or scheduled Apex jobs indicate recurring runtime errors. Data processing, integrations, or scheduled automation is silently failing.'
      : 'Failed batch, future, queueable, or scheduled Apex jobs indicate runtime errors. Data processing, integrations, or scheduled automation may not be completing successfully.';
    items.push(createDebtItem('code', failedSeverity,
      `${failedAsyncJobs.length} Failed Async Apex Job${failedAsyncJobs.length !== 1 ? 's' : ''} in the Last 7 Days`,
      failedDesc,
      'Review failed jobs in Setup → Apex Jobs. Check ApexJob error messages for root causes. Add error notification via Database.BatchableContext.getJobId() or implement an Apex error notification framework.',
      { count: failedAsyncJobs.length, records: failedAsyncJobs.slice(0, 20).map((j: any) => ({ name: j.ApexClass?.Name || 'Unknown', detail: `Failed · ${new Date(j.CreatedDate).toLocaleDateString()}` })) }));
  }

  if (stuckAsyncJobs.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${stuckAsyncJobs.length} Async Apex Job${stuckAsyncJobs.length !== 1 ? 's' : ''} Stuck in Queue for Over 24 Hours`,
      'Jobs in Holding or Queued state for more than 24 hours indicate a blocked Apex queue. Dependent automation is not running.',
      'Abort stuck jobs via Setup → Apex Jobs or System.abortJob(). Investigate whether a prior job is holding the queue. Check for governor limit exhaustion blocking new job enqueue.',
      { count: stuckAsyncJobs.length, records: stuckAsyncJobs.slice(0, 20).map((j: any) => ({ name: j.ApexClass?.Name || 'Unknown', detail: `${j.Status} since ${new Date(j.CreatedDate).toLocaleDateString()}` })) }));
  }

  // ── Active Trace Flags on production users ────────────────────────────────────
  const activeTraceFlags: any[] = (apex as any).activeTraceFlags || [];
  if (activeTraceFlags.length > 0) {
    items.push(createDebtItem('code', 'medium',
      `${activeTraceFlags.length} Active Debug Trace Flag${activeTraceFlags.length !== 1 ? 's' : ''} on Production Users`,
      'Active trace flags generate debug logs for every transaction the user executes, consuming log storage and degrading transaction performance. Trace flags left on after debugging are a common oversight that accumulates silently.',
      'Remove active trace flags in Setup → Debug Logs. Only enable trace flags during active debugging sessions, and always set a short expiration (< 1 hour). Use Apex exception emails or a logging framework instead of persistent debug logs.',
      { count: activeTraceFlags.length, records: activeTraceFlags.map((f: any) => ({ name: (f.TracedEntity && f.TracedEntity.Name) || f.TracedEntityId, detail: `Expires: ${new Date(f.ExpirationDate).toLocaleDateString()}` })) }));
  }

  // CQ-47: Oversized batch scope — Database.executeBatch with scope > 200
  const batchScopeClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    // Inline literal: Database.executeBatch(new Foo(), 500)
    const literalMatch = body.match(/Database\.executeBatch\s*\([^,]+,\s*(\d+)\s*\)/gi);
    if (literalMatch) {
      const over = literalMatch.some((m: string) => {
        const num = parseInt((m.match(/,\s*(\d+)\s*\)$/) || [])[1] || '0', 10);
        return num > 200;
      });
      if (over) return true;
    }
    // Constant declaration in same class: static final Integer BATCH_SIZE = 500
    const constMatch = body.match(/(?:static\s+final\s+Integer|Integer)\s+\w+\s*=\s*(\d+)\s*;/gi);
    if (constMatch) {
      const over = constMatch.some((m: string) => {
        const num = parseInt((m.match(/=\s*(\d+)\s*;$/) || [])[1] || '0', 10);
        return num > 200;
      });
      if (over && /Database\.executeBatch\s*\(/i.test(body)) return true;
    }
    return false;
  });
  if (batchScopeClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'medium',
      `${batchScopeClasses.length} Apex Class${batchScopeClasses.length !== 1 ? 'es' : ''} Use Oversized Batch Scope (> 200)`,
      'Salesforce recommends a batch scope of 200 or fewer records per execution. Larger scopes load more records into heap simultaneously, increasing the risk of heap limit failures (6 MB sync / 12 MB async) — especially in data-heavy batch classes that build collections or perform multiple SOQL calls per record.',
      'Lower the scope argument in Database.executeBatch() to 200 or less. For very large data volumes, use a smaller scope and rely on the platform to manage the number of executions. Note: scope passed via Custom Metadata or Custom Settings will not be detected by this check.',
      { records: batchScopeClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Batch scope > 200 detected — heap limit risk' })) }
    ));
  }

  // CQ-48: String concatenation in loops — heap O(n²) anti-pattern
  const stringConcatLoopClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    // Find String variable declarations (String varName = ...)
    const strVarMatches = body.match(/\bString\s+(\w+)\s*=/gi) || [];
    if (strVarMatches.length === 0) return false;
    const strVarNames = strVarMatches.map((m: string) => {
      const match = m.match(/\bString\s+(\w+)\s*=/i);
      return match ? match[1] : null;
    }).filter(Boolean);
    // Check if any of those variable names appear with += within 800 chars after a loop keyword.
    // Proximity check avoids the nested-paren problem with [^)]* loop header extraction.
    return strVarNames.some((v: string | null) => {
      const loopThenConcat = new RegExp(`\\b(?:for|while)\\b[\\s\\S]{1,800}\\b${v}\\s*\\+=`);
      return loopThenConcat.test(body);
    });
  });
  if (stringConcatLoopClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'medium',
      `${stringConcatLoopClasses.length} Apex Class${stringConcatLoopClasses.length !== 1 ? 'es' : ''} Concatenate Strings Inside Loops`,
      'Using += to build a String inside a for or while loop creates O(n²) heap pressure — each concatenation allocates a new String object the length of all previous concatenations combined. On large collections this is a leading cause of heap limit failures.',
      'Replace String += concatenation in loops with a List<String> that collects the parts, then call String.join(parts, \'\') once after the loop. This reduces heap allocation from O(n²) to O(n).',
      { records: stringConcatLoopClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'String += inside for/while loop — O(n²) heap pressure' })) }
    ));
  }

  // CQ-49: Static collections accumulating across trigger invocations
  const staticCollectionClasses = apex.classes.filter((c: any) => {
    const body = c.Body || '';
    if (/@isTest\b/i.test(body)) return false;
    // Scope to trigger-context classes only
    const isTriggerContext = /\b(Trigger|Handler|Service)\b/i.test(c.Name || '');
    if (!isTriggerContext) return false;
    // Must declare a private static collection field
    if (!/private\s+static\s+(?:List|Map|Set)\s*</i.test(body)) return false;
    // Collection must be populated inside a loop (add/put within 800 chars after loop keyword).
    // Proximity check avoids the nested-paren problem with [^)]* loop header extraction.
    const populatedInLoop = /\b(?:for|while)\b[\s\S]{1,800}\.(add|put)\s*\(/.test(body);
    if (!populatedInLoop) return false;
    // Exclude classes that call clear() — intentional cache pattern
    if (/\.(clear)\s*\(\s*\)/.test(body)) return false;
    return true;
  });
  if (staticCollectionClasses.length > 0) {
    items.push(createDebtItem(
      'code', 'high',
      `${staticCollectionClasses.length} Apex Class${staticCollectionClasses.length !== 1 ? 'es' : ''} Have Static Collections That Accumulate Across Invocations`,
      'Static List, Map, or Set fields persist for the lifetime of the Apex transaction. In trigger-context classes, if these collections are populated inside a loop with no corresponding clear() call, they grow with every record in the batch — a primary cause of heap limit failures at scale.',
      'Reset static collections at the start of each trigger invocation, or use instance variables instead of static fields for per-execution state. If the collection is intentionally used as a query cache, add a clear() call at the transaction boundary to make the intent explicit.',
      { records: staticCollectionClasses.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'private static List/Map/Set populated in loop without clear() — heap accumulation risk' })) }
    ));
  }

  // @InvocableMethod classes with no Apex callers — possibly unused or missing flow wiring
  const invocableOrphans: any[] = (apex as any).invocableOrphans || [];
  if (invocableOrphans.length > 0) {
    items.push(createDebtItem('code', 'low',
      `${invocableOrphans.length} @InvocableMethod Class${invocableOrphans.length !== 1 ? 'es' : ''} With No Apex Callers`,
      `${invocableOrphans.length} class${invocableOrphans.length !== 1 ? 'es have' : ' has'} an @InvocableMethod annotation but no other Apex class references them. @InvocableMethod classes are designed to be called from Flows or Process Builder, so this may be expected. However, if no active flow calls this method, the class is dead code. Accuracy note: Apex-level caller detection only (~78%) — verify each class has an active flow caller.`,
      'Open Flow Builder and confirm each flagged class is referenced in at least one active flow. If no flow calls it, remove the @InvocableMethod or delete the class.',
      { records: invocableOrphans.slice(0, 50) }
    ));
  }

  // Orphan Apex classes — not referenced by any other Apex class and not an annotated entry point
  const apexOrphanCandidates: any[] = (apex as any).apexOrphanCandidates || [];
  if (apexOrphanCandidates.length > 0) {
    const sev = apexOrphanCandidates.length >= 20 ? 'medium' : 'low';
    items.push(createDebtItem('code', sev,
      `${apexOrphanCandidates.length} Apex Class${apexOrphanCandidates.length !== 1 ? 'es' : ''} With No References in Other Classes`,
      `${apexOrphanCandidates.length} non-test, non-entry-point Apex class${apexOrphanCandidates.length !== 1 ? 'es are' : ' is'} not referenced in any other Apex class body. Excluded: test classes, @AuraEnabled, @InvocableMethod, @RestResource, @RemoteAction, abstract/interface, and Schedulable classes. Orphan classes add dead code, inflate the org's Apex character count, and confuse developers. Accuracy note: token-based cross-reference (~76%) — false positives occur for classes called dynamically or from managed packages.`,
      'Review each flagged class. Delete those that are genuinely unused. Classes called via Type.forName, external REST, or managed packages should be documented before deletion.',
      { records: apexOrphanCandidates.slice(0, 50) }
    ));
  }

  // ── Apex classes over 1,000 lines ─────────────────────────────────────────────
  const largeApexClasses: any[] = (apex as any).largeApexClasses || [];
  if (largeApexClasses.length >= 1) {
    const largeSeverity = largeApexClasses.length >= 16 ? 'high' : largeApexClasses.length >= 6 ? 'medium' : 'low';
    const largeDesc = largeApexClasses.length >= 6
      ? 'Classes over 1,000 lines without comments typically combine multiple responsibilities, making them difficult to test, maintain, and extend. Very large classes (2,000+ lines) are a strong indicator of missing service/handler decomposition.'
      : 'Classes over 1,000 lines without comments typically combine multiple responsibilities, making them harder to maintain.';
    const largeRec = largeApexClasses.length >= 6
      ? 'Refactor large classes by extracting discrete responsibilities into separate service classes. Target single-responsibility classes under 300 lines. Prioritize the largest classes first — they carry the highest change risk.'
      : 'Refactor large classes by extracting discrete responsibilities into separate service classes.';
    items.push(createDebtItem('code', largeSeverity,
      `${largeApexClasses.length} Apex Class${largeApexClasses.length !== 1 ? 'es' : ''} Over 1,000 Lines`,
      largeDesc,
      largeRec,
      { count: largeApexClasses.length, records: largeApexClasses.slice(0, 20).map((c: any) => ({ name: c.Name, detail: `${(c.LengthWithoutComments || 0).toLocaleString()} lines` })) }));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Code Quality',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessDataModel(data: DataModelData): CategoryScore {
  const items: DebtItem[] = [];

  // Check for objects without descriptions
  const undescribedObjects = data.objects.filter(
    (obj: any) => !obj.Description || obj.Description.trim() === ''
  );
  if (undescribedObjects.length > 0) {
    items.push(createDebtItem(
      'dataModel',
      'low',
      `${undescribedObjects.length} Custom Objects Without Descriptions`,
      'Objects without descriptions make it hard for new team members to understand the data model.',
      'Add meaningful descriptions explaining what each object represents and its business purpose.',
      { records: undescribedObjects.slice(0, 50).map((o: any) => ({ name: o.QualifiedApiName || o.DeveloperName, detail: 'No description' })) }
    ));
  }

  // Check for fields without descriptions
  const undescribedFields = data.fields.filter(
    (f: any) => !f.Description || f.Description.trim() === ''
  );
  const fieldRatio = data.fields.length > 0
    ? undescribedFields.length / data.fields.length
    : 0;
  if (fieldRatio > 0.5 && undescribedFields.length > 20) {
    items.push(createDebtItem(
      'dataModel',
      'medium',
      `${Math.round(fieldRatio * 100)}% of Custom Fields Lack Descriptions`,
      `${undescribedFields.length} of ${data.fields.length} custom fields have no description.`,
      'Document fields with their business purpose, valid values, and any dependencies.',
      { undescribed: undescribedFields.length, total: data.fields.length }
    ));
  }

  // Build a lookup from custom object Id → DeveloperName__c for name display
  // (must be available before bloatedObjects check so IDs can be resolved to names)
  const customObjIdToName = new Map<string, string>(
    (data.objects || []).map((o: any) => [o.Id, o.DeveloperName + '__c'])
  );

  // Build per-object field counts.
  // Prefer the server-side aggregate (data.fieldsByObject) which is not subject to the 2000-record
  // truncation of the full CustomField query. Fall back to counting from data.fields for orgs
  // where the aggregate was not returned.
  const fieldsByObject = new Map<string, number>();
  if (data.fieldsByObject && Object.keys(data.fieldsByObject).length > 0) {
    for (const [tableId, count] of Object.entries(data.fieldsByObject)) {
      fieldsByObject.set(tableId, count as number);
    }
  } else {
    data.fields.forEach((f: any) => {
      const obj = f.TableEnumOrId;
      fieldsByObject.set(obj, (fieldsByObject.get(obj) || 0) + 1);
    });
  }

  // Check for field sprawl (objects with too many custom fields)
  const bloatedObjects = Array.from(fieldsByObject.entries())
    .filter(([_, count]) => count > 100);
  if (bloatedObjects.length > 0) {
    items.push(createDebtItem(
      'dataModel',
      'high',
      `${bloatedObjects.length} Objects with 100+ Custom Fields`,
      'Objects with excessive fields indicate possible data model issues or unused fields.',
      'Audit field usage, archive unused fields, and consider splitting into related objects.',
      { records: bloatedObjects.map(([tableId, count]) => ({
          name: customObjIdToName.get(tableId) || tableId,
          detail: `${count} custom fields`
        })) }
    ));
  }

  // Custom field limit check — flag objects above 80% of their per-object field limit
  // Standard objects: 500 field limit → 80% = 400
  // Custom objects (__c): 800 field limit → 80% = 640
  // TableEnumOrId is the object API name for standard objects, object ID for custom objects.
  const fieldLimitObjects: { name: string; count: number; limit: number; pct: number }[] = [];
  for (const [tableId, count] of Array.from(fieldsByObject.entries())) {
    const isCustomObject = customObjIdToName.has(tableId);
    const limit = isCustomObject ? 800 : 500;
    const pct = Math.round((count / limit) * 100);
    if (pct >= 80) {
      const name = isCustomObject ? (customObjIdToName.get(tableId) || tableId) : tableId;
      fieldLimitObjects.push({ name, count, limit, pct });
    }
  }
  fieldLimitObjects.sort((a, b) => b.pct - a.pct);
  if (fieldLimitObjects.length > 0) {
    items.push(createDebtItem(
      'dataModel',
      fieldLimitObjects.some(o => o.pct >= 90) ? 'high' : 'medium',
      `${fieldLimitObjects.length} Object${fieldLimitObjects.length !== 1 ? 's' : ''} Above 80% Custom Field Limit`,
      `${fieldLimitObjects.length} object${fieldLimitObjects.length !== 1 ? 's' : ''} have used over 80% of their custom field limit (500 for standard objects, 800 for custom objects). Approaching the limit blocks new field creation on that object.`,
      'Audit and remove unused fields on affected objects. Consider restructuring data into related child objects or using Custom Metadata Types for configuration data.',
      { records: fieldLimitObjects.map(o => ({ name: o.name, detail: `${o.count} / ${o.limit} fields used (${o.pct}%)` })) }
    ));
  }

  const midRangeObjects = Array.from(fieldsByObject.entries())
    .filter(([_, count]) => count >= 50 && count <= 100)
    .sort((a, b) => b[1] - a[1]);
  if (midRangeObjects.length > 0) {
    items.push(createDebtItem(
      'dataModel',
      'low',
      `${midRangeObjects.length} Objects With 50+ Custom Fields`,
      `${midRangeObjects.length} objects have 50 or more custom fields. While below the high-complexity threshold, a high field count on multiple objects increases the total data model surface area and complicates documentation, page layouts, and onboarding.`,
      'Review field usage on each object. Remove or retire fields that are no longer populated. Document field purpose with descriptions.',
      { records: midRangeObjects.map(([tableId, count]) => ({
          name: customObjIdToName.get(tableId) || tableId,
          detail: `${count} custom fields`
        })) }
    ));
  }

  const lowAdoptionFields = data.lowAdoptionFields || [];
  if (lowAdoptionFields.length > 5) {
    const byObject = new Map<string, { field: string; nullRate: number }[]>();
    lowAdoptionFields.forEach(f => {
      if (!byObject.has(f.object)) byObject.set(f.object, []);
      byObject.get(f.object)!.push(f);
    });
    items.push(createDebtItem('dataModel', 'low',
      `${lowAdoptionFields.length} Custom Fields With Low Adoption (>95% Null Rate)`,
      `${lowAdoptionFields.length} custom fields have a null rate above 95% in a sample of recent records across ${byObject.size} object${byObject.size !== 1 ? 's' : ''}. These fields are likely unused — either never populated, populated during a past project that is now complete, or orphaned from a retired process.`,
      'Review each flagged field for business relevance. Fields no longer in use should be deprecated and removed. Document fields that are intentionally sparse (e.g. populated only on a specific record type or at a specific lifecycle stage).',
      { records: lowAdoptionFields.slice(0, 50).map(f => ({ name: f.field, detail: `${f.object} — ${f.nullRate}% null in sample` })) }
    ));
  }

  // Check total custom objects count
  if (data.objects.length > 200) {
    items.push(createDebtItem(
      'dataModel',
      'medium',
      `${data.objects.length} Custom Objects in Org`,
      'A very high number of custom objects may indicate scope creep or abandoned features.',
      'Audit custom objects for usage. Archive or delete objects that are no longer needed.',
      { count: data.objects.length }
    ));
  }

  // Lookup fields with cascade delete enabled
  const cascadeDeleteFields = data.cascadeDeleteFields || [];
  if (cascadeDeleteFields.length > 0) {
    items.push(createDebtItem('dataModel', 'high',
      `${cascadeDeleteFields.length} Lookup Field${cascadeDeleteFields.length !== 1 ? 's' : ''} With Cascade Delete Enabled`,
      `${cascadeDeleteFields.length} lookup field${cascadeDeleteFields.length !== 1 ? 's' : ''} have cascade delete enabled. Deleting a parent record permanently and silently destroys all child records on this lookup. Unlike master-detail, there is no warning — bulk deletes, Data Loader operations, or automated processes can cause irreversible mass data loss.`,
      'Audit each cascade-delete lookup. Disable cascade delete and replace with before-delete Apex triggers or Process Builder/Flow logic that either blocks the delete or moves child records to an archive status. Ensure delete operations have rollback capability.',
      { records: cascadeDeleteFields.slice(0, 50).map((f: any) => ({ name: f.DeveloperName, detail: `${f.TableEnumOrId} — cascade delete enabled` })) }
    ));
  }

  // Formula fields approaching 3,900-char compiled size limit
  const formulaFields = data.formulaFields || [];
  const longFormulaFields = formulaFields.filter((f: any) =>
    f.formula && estimateCompiledFormulaLength(f.formula) > 3200
  );
  if (longFormulaFields.length > 0) {
    const critical = longFormulaFields.filter((f: any) => estimateCompiledFormulaLength(f.formula) > 3600);
    const sev = critical.length > 0 ? 'high' : 'medium';
    items.push(createDebtItem('dataModel', sev,
      `${longFormulaFields.length} Formula Field${longFormulaFields.length !== 1 ? 's' : ''} Approaching 3,900-Character Compiled Limit`,
      `Salesforce enforces a 3,900-character compiled-size limit on formula fields. ${longFormulaFields.length} field${longFormulaFields.length !== 1 ? 's have' : ' has'} an estimated compiled size above 3,200 characters (estimated from raw formula length plus cross-object reference and nested logic overhead). Fields that exceed the limit cannot be saved — future edits will fail until the formula is shortened.`,
      'Review each flagged formula field in Setup → Object Manager. Replace multi-hop cross-object references with formula fields closer to the source object, consolidate nested IF/CASE branches, or split a large formula across multiple helper formula fields. The compiled character count is displayed in the formula editor.',
      { records: longFormulaFields.slice(0, 30).map((f: any) => ({
          name: f.name,
          detail: `${f.object} — ~${estimateCompiledFormulaLength(f.formula).toLocaleString()} estimated compiled chars (raw: ${f.formula.length.toLocaleString()})`
        })) }
    ));
  }

  // Large data volume objects (>1M records)
  const ldvObjects = data.ldvObjects || [];
  if (ldvObjects.length > 0) {
    items.push(createDebtItem('dataModel', 'high',
      `${ldvObjects.length} Object${ldvObjects.length !== 1 ? 's' : ''} With Large Data Volumes (500k+ Records)`,
      `${ldvObjects.length} object${ldvObjects.length !== 1 ? 's have' : ' has'} over 500,000 records. Large data volumes increase report query time, SOQL governor limit exposure, and Search indexing lag. Without selective indexes and skinny tables, record-triggered Flows and Apex queries on LDV objects frequently hit query row limits or time out.`,
      'Enable selective indexes on frequently queried fields for LDV objects. Review record-triggered automations — flows and triggers on LDV objects require highly selective WHERE clauses. Consider archiving or offloading historical records using Big Objects or Data Archival products.',
      { records: ldvObjects.map((o: any) => ({ name: o.name, detail: `${o.count.toLocaleString()} records` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Data Model',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessServiceCloud(data: ServiceCloudData): CategoryScore {
  const items: DebtItem[] = [];

  // Check for excessive case record types
  if (data.caseRecordTypes.length > 10) {
    items.push(createDebtItem(
      'serviceCloud',
      'medium',
      `${data.caseRecordTypes.length} Case Record Types`,
      'Too many record types adds complexity to page layouts, automation, and reporting.',
      'Consolidate record types where possible. Use picklist values for minor variations.',
      { records: data.caseRecordTypes.map((rt:any) => ({ name: rt.Name })) }
    ));
  }

  // Check for inactive case record types
  const inactiveRT = data.caseRecordTypes.filter((rt: any) => !rt.IsActive);
  if (inactiveRT.length > 0) {
    items.push(createDebtItem(
      'serviceCloud',
      'low',
      `${inactiveRT.length} Inactive Case Record Types`,
      'Inactive record types add clutter and confusion to the org.',
      'Delete inactive record types that are no longer needed after verifying no dependencies.',
      { records: inactiveRT.slice(0, 50).map((rt: any) => ({ name: rt.Name || rt.DeveloperName, detail: rt.SobjectTypeLabel || rt.SobjectType || '' })) }
    ));
  }

  // Check for excessive queues — exclude managed-package queues (DeveloperName contains __ indicating a namespace prefix)
  const adminQueues = (data.queues || []).filter((q: any) => {
    const dev: string = q.DeveloperName || q.Name || '';
    return !dev.includes('__');
  });
  if (adminQueues.length > 25) {
    items.push(createDebtItem(
      'serviceCloud',
      'medium',
      `${adminQueues.length} Queues Configured`,
      'Excessive queues can indicate routing complexity that is hard to manage.',
      'Review queue usage and consolidate underutilized queues. Consider Omni-Channel routing.',
      { records: adminQueues.slice(0, 50).map((q: any) => ({ name: q.Name, detail: q.DeveloperName || '' })) }
    ));
  }

  // Check for missing case assignment rules — Salesforce allows only 1 active rule at a time,
  // so > 1 is unreachable. Fire when no active rule exists and queues are present (implying
  // routing is expected but not automated).
  if (data.assignmentRules.length === 0 && (data.queues || []).length > 0) {
    items.push(createDebtItem(
      'serviceCloud',
      'medium',
      'No Active Case Assignment Rules',
      'Cases may be manually assigned with no automated routing. With queues configured but no active Case Assignment Rule, new cases land in the default owner or assignee and rely entirely on manual triage.',
      'Create and activate a Case Assignment Rule in Setup → Case Assignment Rules. Define rule entries that route cases to the appropriate queue based on origin, priority, product, or other criteria.',
      { count: 0 }
    ));
  }

  // Check for missing escalation rules — fire when no active escalation rule exists and queues
  // are present, indicating escalation is expected but not automated.
  if (data.escalationRules.length === 0 && (data.queues || []).length > 0) {
    items.push(createDebtItem(
      'serviceCloud',
      'medium',
      'No Escalation Rules Configured',
      'No active Escalation Rules are configured. Cases that breach response time thresholds will not be automatically escalated to senior agents or managers. High-priority cases may stall without visibility.',
      'Configure Escalation Rules in Setup → Escalation Rules. Define escalation criteria based on case age, priority, or status, and specify the target queue or user to reassign to when a case escalates.',
      { count: 0 }
    ));
  }

  // Unverified Organization-Wide Email Addresses — fail silently no longer, fail hard (Spring '26)
  const unverifiedOWAs = (data.unverifiedOWAs || []);
  if (unverifiedOWAs.length > 0) {
    items.push(createDebtItem(
      'serviceCloud',
      'high',
      `${unverifiedOWAs.length} Unverified Organization-Wide Email Address${unverifiedOWAs.length !== 1 ? 'es' : ''}`,
      `As of Spring '26, unverified Organization-Wide Email Addresses fail to send entirely — they no longer fall back to noreply@salesforce.com. ${unverifiedOWAs.length} unverified address${unverifiedOWAs.length !== 1 ? 'es' : ''} found.`,
      'Verify all Organization-Wide Email Addresses in Setup → Organization-Wide Addresses. Each address must be verified by the mailbox owner before Spring \'26 enforcement.',
      { records: unverifiedOWAs.slice(0, 50).map((o: any) => ({ name: o.Address || o.Id, detail: 'Unverified OWA — emails from this address fail to send (Spring \'26)' })) }
    ));
  }

  // ── Omnichannel ──────────────────────────────────────────────────────────────

  // OC-1: No ServiceChannels despite queues existing
  // ServiceChannel uses safeQuery with .catch(() => ({ records: [] })) — a permissions error
  // or disabled Omni-Channel feature returns silently empty. Suppress if Live Chat buttons or
  // MIAW/ESW deployments exist: those require Omni-Channel service channels to function, so
  // empty serviceChannels in that context almost certainly means the query failed, not that
  // channels are absent.
  const hasOmniSignals =
    (data.liveChatButtons || []).length > 0 ||
    (data.miawChannels || []).length > 0 ||
    (data.embeddedServiceConfigs || []).length > 0 ||
    (data.presenceConfigurations || []).length > 0 ||
    (data.routingConfigurations || []).length > 0 ||
    (data.serviceChannels || []).length > 0;

  // OC-2: RoutingConfiguration uses Tab-based capacity (legacy)
  const tabCapacityConfigs = (data.routingConfigurations || []).filter((rc: any) => rc.CapacityType === 'Tab');
  if (tabCapacityConfigs.length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${tabCapacityConfigs.length} Routing Configuration${tabCapacityConfigs.length !== 1 ? 's' : ''} Use Legacy Tab-Based Capacity`,
      'Tab-based capacity counts browser tabs, not work complexity. Agents can be overloaded with high-effort items. Salesforce replaced this with Count and Percentage-based capacity models.',
      'Update Routing Configurations to use Count or Percentage-based capacity. This requires re-evaluating agent capacity limits across all queues.',
      { records: tabCapacityConfigs.map((rc: any) => ({ name: rc.DeveloperName, detail: 'CapacityType = Tab — legacy model' })) }));
  }

  // OC-3: RoutingConfiguration has no PushTimeout — stalled work never re-routed
  const noPushTimeout = (data.routingConfigurations || []).filter((rc: any) => !rc.PushTimeout || rc.PushTimeout === 0);
  if (noPushTimeout.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${noPushTimeout.length} Routing Configuration${noPushTimeout.length !== 1 ? 's' : ''} Have No Push Timeout`,
      'Without a push timeout, work items that agents do not accept sit indefinitely in the assigned state, silently violating SLAs and blocking queue throughput.',
      'Set a push timeout (60–120 seconds recommended) on all Routing Configurations so unaccepted work items are re-queued automatically.',
      { records: noPushTimeout.map((rc: any) => ({ name: rc.DeveloperName, detail: 'PushTimeout = 0 — work can stall indefinitely' })) }));
  }

  // OC-4: All RoutingConfigurations use MostAvailable — no skills-based routing
  const allMostAvailable = (data.routingConfigurations || []).length > 0 &&
    (data.routingConfigurations || []).every((rc: any) => rc.RoutingModel === 'MostAvailable' || rc.RoutingModel === 'LeastActive');
  if (allMostAvailable) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'No Skills-Based Routing Configured — All Queues Use Availability-Only Routing',
      'All Routing Configurations use availability-based routing (Most Available / Least Active). Specialized cases (billing, technical, escalations) are sent to any available agent, reducing first-contact resolution and increasing transfers.',
      'Implement skills-based routing for differentiated support tiers. Define agent skills in Setup → Omni-Channel → Skills and assign routing configurations to use skill requirements.'));
  }

  // OC-5: PresenceConfiguration capacity = 0 or null
  const noCapacityPresence = (data.presenceConfigurations || []).filter((pc: any) => !pc.Capacity || pc.Capacity === 0);
  if (noCapacityPresence.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${noCapacityPresence.length} Presence Configuration${noCapacityPresence.length !== 1 ? 's' : ''} Have No Capacity Limit`,
      'Presence Configurations with no capacity limit allow agents to receive unlimited simultaneous work items, causing overload and breaking workload balancing.',
      'Set a capacity limit on all Presence Configurations. Typical values are 5–10 for chat-only agents, 2–4 for mixed voice/chat. Review with supervisors to calibrate.',
      { records: noCapacityPresence.map((pc: any) => ({ name: pc.DeveloperName, detail: 'Capacity = 0 — no concurrency limit on agents' })) }));
  }

  // OC-6: No PresenceConfigurations despite ServiceChannels existing
  if ((data.presenceConfigurations || []).length === 0 && (data.serviceChannels || []).length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'No Presence Configurations Defined Despite Active Service Channels',
      'Service Channels are configured but no Presence Configurations exist. Agents have no presence statuses, cannot receive routed work, and supervisor monitoring is unavailable.',
      'Create Presence Configurations in Setup → Omni-Channel → Presence Configurations. Assign them to agent profiles.'));
  }

  // ── Knowledge ──────────────────────────────────────────────────────────────

  // KN-1: Knowledge enabled but zero published articles
  if (data.knowledgeEnabled && (data.publishedArticleCount || 0) === 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'Knowledge Enabled but No Published Articles Found',
      'No published Knowledge articles detected despite Service Cloud configuration. Article recommendations, Einstein Replies, and search deflection are all non-functional without published content.',
      'Publish initial Knowledge articles for your top case categories. Use existing case resolution notes as source material. Set a target of 50+ articles before enabling agent-facing Knowledge search.'));
  }

  // KN-2: Stalled drafts
  if ((data.draftStalledCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.draftStalledCount} Draft Knowledge Articles Stalled for 180+ Days`,
      'Draft articles not modified in over 6 months indicate broken authoring workflows — missing approval processes, no owner accountability, or no article lifecycle automation.',
      'Audit stalled draft articles. Assign owners and due dates. Implement an approval process to move articles from Draft to Published with defined SLAs.',
      { count: data.draftStalledCount }));
  }

  // KN-3: Stale published articles (12+ months)
  if ((data.staleArticleCount || 0) > 0) {
    const severity = data.staleArticleCount >= 10 ? 'high' : 'medium';
    items.push(createDebtItem('serviceCloud', severity,
      `${data.staleArticleCount} Published Knowledge Articles Not Updated in 12+ Months`,
      'Stale published articles degrade search quality, cause incorrect agent guidance, and actively harm customer-facing deflection. Salesforce recommends a 6–12 month review cycle.',
      'Implement an article review workflow triggered by LastModifiedDate. Set article expiry dates and assign article owners responsible for periodic reviews.',
      { count: data.staleArticleCount }));
  }

  // KN-4: No Data Category Groups
  if ((data.dataCategoryGroupCount || 0) === 0 && (data.publishedArticleCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      'No Data Category Groups Configured — Knowledge Cannot Be Filtered by Audience',
      'Without data categories, article visibility cannot be segmented by audience (internal vs. customer vs. partner) and search filtering is unavailable. This is a fundamental governance gap.',
      'Create Data Category Groups in Setup → Data Categories for each dimension (Product, Topic, Audience). Assign categories to all published articles.'));
  }

  // KN-5: Published articles with no data category
  if ((data.uncategorizedArticleCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.uncategorizedArticleCount} Published Articles Have No Data Category Assignment`,
      'Uncategorized articles are not visible through category-based channel filtering, meaning customers or partners cannot find relevant content through filtered search.',
      'Assign at least one data category to every published article. Use bulk assignment in the Knowledge Management setup or via Data Loader.',
      { count: data.uncategorizedArticleCount }));
  }

  // KN-6: ValidationStatus blank on published articles
  if ((data.articlesWithoutValidationCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.articlesWithoutValidationCount} Published Articles Have No Validation Status`,
      'Published articles without a validation status had no editorial review enforced before publication — content accuracy is unverified.',
      'Set ValidationStatus on all published articles. Implement an approval process that requires validation before articles can be published.',
      { count: data.articlesWithoutValidationCount }));
  }

  // ── Entitlements ────────────────────────────────────────────────────────────

  // ENT-1: Active Entitlement Processes without Business Hours
  if ((data.entitlementProcessesWithoutBusinessHours || []).length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${data.entitlementProcessesWithoutBusinessHours.length} Active Entitlement Process${data.entitlementProcessesWithoutBusinessHours.length !== 1 ? 'es' : ''} Have No Business Hours Assigned`,
      'Without business hours, SLA milestone countdowns run 24/7 including weekends and holidays. This causes false SLA violations overnight and on weekends, invalidating all SLA reporting.',
      'Assign Business Hours to all active Entitlement Processes in Setup → Entitlements → Entitlement Processes. Create separate Business Hours records for different support tiers (standard vs. premium).',
      { records: data.entitlementProcessesWithoutBusinessHours.map((ep: any) => ({ name: ep.Name, detail: 'No Business Hours — SLA runs 24/7' })) }));
  }

  // ENT-2: Active Entitlement Processes that have milestones but no MilestoneAction records
  if ((data.entitlementProcessesWithoutMilestoneActions || []).length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${data.entitlementProcessesWithoutMilestoneActions.length} Active Entitlement Process${data.entitlementProcessesWithoutMilestoneActions.length !== 1 ? 'es' : ''} Have Milestones With No Milestone Actions`,
      'These entitlement processes have milestones defined but no MilestoneAction records — meaning no automated escalation, notification, or action fires on milestone warning or violation. SLA tracking is passive and operators must manually monitor dashboards for breaches.',
      'Configure warning and violation actions on each milestone in active Entitlement Processes via Setup → Entitlements → Entitlement Processes. At minimum, add email alerts to case owners and managers when SLAs are breached.',
      { records: data.entitlementProcessesWithoutMilestoneActions.map((ep: any) => ({ name: ep.Name, detail: 'Milestones exist but no MilestoneAction configured — SLA breach notifications silent' })) }));
  }

  // ENT-3: Open cases with entitlement but no SLA start date
  if ((data.openCasesEntitlementNoSla || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.openCasesEntitlementNoSla} Open Cases Have an Entitlement but No SLA Start Date`,
      'Cases with an entitlement assigned but no SlaStartDate mean the SLA clock never started. These cases are breaching SLAs silently with no tracking.',
      'Investigate why SlaStartDate is null — typically the case does not meet the entitlement activation criteria. Review the Entitlement Process activation rules and case field requirements.',
      { count: data.openCasesEntitlementNoSla }));
  }

  // ENT-4: Service Contracts without Entitlements
  if ((data.serviceContractsWithoutEntitlements || []).length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.serviceContractsWithoutEntitlements.length} Service Contract${data.serviceContractsWithoutEntitlements.length !== 1 ? 's' : ''} Have No Linked Entitlements`,
      'Service Contracts without entitlements are skeleton records — they exist in the data model but enforce no SLA rules. These are a common outcome of incomplete Service Cloud implementations.',
      'Add Entitlement records to all Service Contracts. Link each Entitlement to the appropriate Entitlement Process to activate SLA tracking.',
      { records: data.serviceContractsWithoutEntitlements.map((sc: any) => ({ name: sc.Name, detail: 'Service Contract with no Entitlement — SLA not enforced' })) }));
  }

  // ── Email-to-Case ────────────────────────────────────────────────────────────

  // ETC-0: Threading not enabled at feature level — only fires when Email-to-Case is confirmed
  // enabled but threading is explicitly disabled. If neither setting is returned by the API,
  // skip the check to avoid false positives.
  if ((data as any).emailToCaseEnabled === true && (data as any).emailToCaseThreadingEnabled === false) {
    items.push(createDebtItem('serviceCloud', 'high',
      'Email-to-Case Threading Not Enabled',
      'Email-to-Case threading is disabled at the org level. Without threading, every customer reply creates a new case rather than appending to the existing one, inflating case volume and fragmenting conversation history across multiple cases.',
      'Enable Email-to-Case threading in Setup → Email-to-Case → Settings. Ensure all outbound case email templates include the {!Case.Thread_Id} merge field so reply emails carry the threading token.',
      {}));
  }

  // ETC-1: Email routing addresses without TLS
  const noTlsAddresses = (data.emailRoutingAddresses || []).filter((a: any) => !a.TlsMode || a.TlsMode === 'Disabled');
  if (noTlsAddresses.length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${noTlsAddresses.length} Email-to-Case Routing Address${noTlsAddresses.length !== 1 ? 'es' : ''} Without TLS`,
      'Email-to-Case routing addresses without TLS transmit customer communications in plaintext, exposing PII and violating GDPR/CCPA requirements.',
      'Enable TLS (Preferred or Required) on all Email-to-Case routing addresses in Setup → Email-to-Case → Routing Addresses.',
      { records: noTlsAddresses.map((a: any) => ({ name: a.RoutingName || a.EmailAddress, detail: `TLS: ${a.TlsMode || 'Disabled'} — customer emails transmitted in plaintext` })) }));
  }

  // ETC-2: Email routing addresses with no owner/queue
  const noOwnerAddresses = (data.emailRoutingAddresses || []).filter((a: any) => !a.OwnerId);
  if (noOwnerAddresses.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${noOwnerAddresses.length} Email-to-Case Routing Address${noOwnerAddresses.length !== 1 ? 'es' : ''} Have No Default Owner`,
      'Email-to-Case addresses with no default owner or queue create cases with no owner, making them invisible to all agents and queues.',
      'Assign a default owner (queue or user) to every Email-to-Case routing address in Setup → Email-to-Case → Routing Addresses.',
      { records: noOwnerAddresses.map((a: any) => ({ name: a.RoutingName || a.EmailAddress, detail: 'No OwnerId — cases created with no owner' })) }));
  }

  // ETC-3: Email threading gap
  if ((data.emailThreadingGapCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.emailThreadingGapCount} Inbound Emails in the Last 30 Days Created New Cases Instead of Threading`,
      'Customer reply emails without a thread identifier create new cases instead of appending to existing ones, inflating case volume and losing conversation context.',
      'Ensure Email-to-Case threading tokens are included in all outbound case emails. Verify the email template includes the {!Case.Thread_Id} merge field. Check that threading is enabled in Email-to-Case settings.',
      { count: data.emailThreadingGapCount }));
  }

  // ETC-4: EmailServicesAddress with no sender restrictions
  const unrestrictedEmailServices = (data.emailServicesAddresses || []).filter((a: any) => !a.AuthorizedSenders);
  if (unrestrictedEmailServices.length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${unrestrictedEmailServices.length} Email Service Address${unrestrictedEmailServices.length !== 1 ? 'es' : ''} Accept Emails from Any Sender`,
      'Email service addresses with no authorized sender restrictions can be exploited to generate spam cases, exhaust daily email limits (5,000/day), and drop legitimate inbound emails.',
      'Add authorized sender restrictions to Email Service Addresses in Setup → Email Services. Use domain-based filtering (e.g. *.yourcompany.com) at minimum.',
      { records: unrestrictedEmailServices.map((a: any) => ({ name: a.LocalPart, detail: 'No AuthorizedSenders restriction — accepts any sender' })) }));
  }

  // ── Live Chat / Messaging ────────────────────────────────────────────────────

  // MSG-1: LiveChatButton routing not Omni-Channel
  const nonOmniChatButtons = (data.liveChatButtons || []).filter((b: any) => b.RoutingType !== 'Omni');
  if (nonOmniChatButtons.length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${nonOmniChatButtons.length} Live Chat Button${nonOmniChatButtons.length !== 1 ? 's' : ''} Not Routed Through Omni-Channel`,
      'Chat buttons using legacy button-based routing bypass Omni-Channel capacity management entirely. Chat volume is invisible to agent workload calculations, causing overload and inaccurate queue metrics.',
      'Update Live Chat Button routing type to Omni-Channel in Setup → Live Agent → Chat Buttons & Invitations. Create a corresponding Service Channel for Chats.',
      { records: nonOmniChatButtons.map((b: any) => ({ name: b.DeveloperName, detail: `RoutingType: ${b.RoutingType} — bypasses Omni-Channel` })) }));
  }

  // MSG-2: Active LiveChatDeployments with no EmbeddedServiceConfig
  if ((data.liveChatDeployments || []).length > 0 && (data.embeddedServiceConfigs || []).length === 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${data.liveChatDeployments.length} Active Legacy Live Agent Deployment${data.liveChatDeployments.length !== 1 ? 's' : ''} — No Embedded Service Config Found`,
      'Active LiveChatDeployments without an Embedded Service Config indicate the org is on the legacy LiveAgent JavaScript stack. Embedded Service provides enhanced branding, mobile SDK support, and the migration path to Messaging for In-App and Web.',
      'Create an Embedded Service Deployment in Setup → Embedded Service Deployments. Migrate the legacy LiveAgent snippet to the Embedded Service Chat snippet.',
      { records: data.liveChatDeployments.map((d: any) => ({ name: d.DeveloperName, detail: 'Legacy LiveAgent deployment — no Embedded Service Config' })) }));
  }

  // MSG-3: Legacy LiveChat only, MIAW not adopted
  // MIAW is detected via EmbeddedServiceMessagingChannel (the actual MIAW object) OR
  // EmbeddedServiceConfig (covers older MIAW deployments). MessagingChannel covers
  // SMS/WhatsApp/Facebook — those are NOT MIAW and must not suppress this finding.
  const hasMiaw = (data.miawChannels || []).length > 0 || (data.embeddedServiceConfigs || []).length > 0;
  if ((data.liveChatButtons || []).length > 0 && !hasMiaw) {
    items.push(createDebtItem('serviceCloud', 'high',
      'Legacy Live Chat Active but Messaging for In-App and Web (MIAW) Not Adopted',
      'The org uses Legacy Live Chat exclusively with no Messaging for In-App and Web (MIAW) deployment detected. MIAW is the strategic successor — it provides asynchronous messaging, bot integration, and unified conversation history.',
      'Begin the transition to Messaging for In-App and Web. Create an Embedded Service Messaging deployment in Setup → Messaging Settings. Legacy Live Chat is on a deprecation trajectory.',
      { count: data.liveChatButtons.length }));
  }

  // MSG-4: Chat buttons pointing to empty queues
  const chatButtonQueueIds = (data.liveChatButtons || []).map((b: any) => b.QueueId).filter(Boolean);
  const queueIds = new Set(data.queues.map((q: any) => q.Id));
  const orphanedChatButtons = chatButtonQueueIds.filter((id: string) => !queueIds.has(id));
  if (orphanedChatButtons.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${orphanedChatButtons.length} Live Chat Button${orphanedChatButtons.length !== 1 ? 's' : ''} Point to Queues That May Be Empty or Deleted`,
      'Chat buttons routing to empty or missing queues silently fail — chats queue indefinitely with no agent to accept them.',
      'Verify each Live Chat Button is linked to an active queue with members. Review Setup → Live Agent → Chat Buttons & Invitations.',
      { count: orphanedChatButtons.length }));
  }

  // ── Service Console ──────────────────────────────────────────────────────────

  // SC-1: No Console App
  // AppDefinition is profile-filtered — both standard SOQL and Tooling API return only apps
  // visible to the running user's profile. A Console app assigned to agent profiles but not
  // the assessing admin's profile will not appear, producing a false positive.
  //
  // Suppress entirely if strong Console-adjacent signals exist:
  //   - Omni-Channel ServiceChannels configured (requires Console to be useful)
  //   - Active Live Chat buttons (agents need Console for the chat widget)
  //   - MIAW channels deployed (ESW messaging requires Console)
  // These signals mean a Console app almost certainly exists — we just can't see it.
  const hasConsoleSignals =
    (data.serviceChannels || []).length > 0 ||
    hasOmniSignals;

  if ((data.consoleApps || []).length === 0 && data.queues.length > 0 && data.appDefQueryWorked && !hasConsoleSignals) {
    items.push(createDebtItem('serviceCloud', 'high',
      'No Lightning Service Console App Detected',
      'No Lightning App with Console navigation style was found in this org. Agents may be using standard tab navigation for case management, losing split-view, workspace tabs, the utility bar (Omni-Channel widget, macros, telephony), and keyboard shortcuts.',
      'Create a Lightning App with Navigation Style = Console in Setup → App Manager. Add Omni-Channel, Knowledge, and case quick actions to the utility bar. Assign the app to agent profiles.'));
  }

  const hasConsoleApp = (data.consoleApps || []).length > 0;

  // SC-2: No active Macros — only meaningful when a console app exists
  if ((data.activeMacroCount || 0) === 0 && hasConsoleApp) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'No Active Macros Configured',
      'A Service Console app is configured but no active macros exist. Macros automate repetitive agent actions (close case, send standard reply, update status field) and are one of the most accessible AHT reduction tools in Service Cloud.',
      'Create macros for the top 10 most common agent actions in Setup → Macros. Start with case closure, standard acknowledgement emails, and status transitions. Macros require Quick Actions on the Case page layout.',
      { count: 0 }));
  }

  // SC-3: No active Einstein Next Best Action strategy — only flag when console exists;
  // NBA is an optional licensed feature so use low severity to avoid noise
  if ((data.activeRecommendationStrategyCount || 0) === 0 && hasConsoleApp) {
    items.push(createDebtItem('serviceCloud', 'low',
      'No Einstein Next Best Action Recommendation Strategies Configured',
      'A Service Console app is configured but no active Einstein Next Best Action Recommendation Strategies exist. NBA surfaces contextual guidance to agents (knowledge article suggestions, entitlement checks, follow-up tasks) at the point of work.',
      'If Einstein NBA is licensed, create Recommendation Strategies in Setup → Einstein → Next Best Action. Add a Recommendations component to the Case record page in the Service Console. If not licensed, evaluate whether NBA would reduce escalation rates for your top case categories.',
      { count: 0 }));
  }

  // SC-4: CTI licensed but no softphone layout
  if ((data.callCenters || 0) > 0 && (data.softphoneLayouts || 0) === 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'Call Center Configured but No Default Softphone Layout Assigned',
      'A Call Center is configured but no default Softphone Layout is defined. Agents cannot use the integrated softphone in the console — call controls, screen pops, and call logging are all manual.',
      'Create a Softphone Layout in Setup → Call Centers → Softphone Layouts and mark it as default. Assign it to agent profiles.',
      { count: data.callCenters }));
  }

  // ── Messaging Compliance ──────────────────────────────────────────────────────

  // MSG-5: Messaging Channels without OPTOUT keyword — TCPA/GDPR risk
  const messagingChannelsNoOptOut = data.messagingChannelsNoOptOut || [];
  if (messagingChannelsNoOptOut.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${messagingChannelsNoOptOut.length} Messaging Channel${messagingChannelsNoOptOut.length !== 1 ? 's' : ''} Without OPTOUT Keyword — TCPA/GDPR Risk`,
      `${messagingChannelsNoOptOut.length} active Messaging Channel${messagingChannelsNoOptOut.length !== 1 ? 's' : ''} have no OPTOUT keyword configured. Customers cannot opt out of messages, violating TCPA (US), GDPR (EU), and CASL (Canada). This is a compliance and legal liability.`,
      'Configure an OPTOUT keyword on each Messaging Channel in Setup → Messaging → Messaging Settings. Map the keyword to a Flow that immediately stops outbound messages and updates the contact record.',
      { records: messagingChannelsNoOptOut.slice(0, 30).map((ch: any) => ({ name: ch.DeveloperName, detail: `${ch.MessagingPlatformType} — no OPTOUT keyword` })) }));
  }

  // ── SLA & Case Health ────────────────────────────────────────────────────────

  // SLA-1: Active SLA milestone violations
  const violatedMilestones = data.violatedMilestones || [];
  if (violatedMilestones.length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${violatedMilestones.length} Open Cases With Active SLA Milestone Violations`,
      'SLA milestones are in violation — target time has passed without completion. These cases are actively breaching contracted SLA terms. Milestone violation actions (alerts, escalations) may not be configured or have already fired without resolution.',
      'Review violated milestones in the Entitlement Milestones dashboard. Configure milestone violation actions (email alerts, queue reassignments) in Setup → Entitlements → Entitlement Processes for each milestone.',
      { records: violatedMilestones.slice(0, 50).map((m: any) => ({ name: m.MilestoneName, detail: `Case ${m.CaseId} — target: ${m.TargetDate ? new Date(m.TargetDate).toLocaleDateString() : 'none'}` })) }));
  }

  // SLA-2: Open escalated cases with no activity in 3+ days
  const staleEscalatedCases = data.staleEscalatedCases || [];
  if (staleEscalatedCases.length > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${staleEscalatedCases.length} Open Escalated Cases With No Activity in 3+ Days`,
      'These cases have IsEscalated = true but have not been modified in over 3 days. Escalation rules fired but no one acted — the escalation path is broken, routing is failing, or queue ownership is unclear.',
      'Review each escalated case. Ensure escalation rules trigger queue reassignments or direct notifications with owner accountability. Add a flow to auto-reassign stalled escalated cases after 48 hours.',
      { records: staleEscalatedCases.slice(0, 50).map((c: any) => ({ name: c.CaseNumber || c.Id, detail: c.Subject || 'No subject' })) }));
  }

  // SLA-3: Open cases not modified in 7+ days (stuck/untriaged)
  const staleCases = data.staleCases || [];
  if (staleCases.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${staleCases.length} Open Cases Not Modified in 7+ Days`,
      'These cases have been open and untouched for over a week. Dormant open cases indicate routing failures, absent queue owners, or agents not working their queues — all leading to SLA breaches.',
      'Audit the owners and queues of dormant cases. Set up escalation rules or flow-based alerts that fire when open cases exceed 5 days without modification. Add supervisor dashboard views for case age.',
      { records: staleCases.slice(0, 50).map((c: any) => ({ name: c.CaseNumber || c.Id, detail: c.Subject || 'No subject' })) }));
  }

  // SLA-4: High zero-touch case close rate
  const closedTotal = data.closedCasesTotal90Days || 0;
  const closedWithActivity = data.closedCasesWithComments90Days || 0;
  if (closedTotal > 0 && closedWithActivity < closedTotal * 0.5) {
    const zeroTouchPct = Math.round(((closedTotal - closedWithActivity) / closedTotal) * 100);
    items.push(createDebtItem('serviceCloud', 'high',
      `${zeroTouchPct}% of Cases Closed in Last 90 Days Have No Documented Activity`,
      `${zeroTouchPct}% of recently closed cases have no case comments. Cases closed without documented interaction have no resolution notes, produce no Knowledge content, and corrupt Einstein Case Classification training data.`,
      'Implement a validation rule or flow requiring at least one internal note or email before case closure. Train agents to document resolution steps as case comments.',
      { count: closedTotal - closedWithActivity }));
  }

  // SLA-5: Expired entitlements still active on open cases
  const expiredEntitlements = data.expiredActiveEntitlements || [];
  if (expiredEntitlements.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${expiredEntitlements.length} Entitlement${expiredEntitlements.length !== 1 ? 's' : ''} Past End Date Still Marked Active`,
      'Entitlement records past their EndDate that remain Active produce invalid SLA metrics — cases linked to these entitlements have SLA clocks running under lapsed contract terms, and customers whose contracts have ended may still receive SLA protection.',
      'Create a scheduled Flow or Apex job to deactivate Entitlements when EndDate passes. Review open cases linked to expired entitlements and either re-entitle or manually close SLA tracking.',
      { records: expiredEntitlements.slice(0, 50).map((e: any) => ({ name: e.Name, detail: `EndDate: ${e.EndDate ? new Date(e.EndDate).toLocaleDateString() : 'none'}` })) }));
  }
  if ((data.openCasesExpiredEntitlementCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'critical',
      `${data.openCasesExpiredEntitlementCount} Open Cases Linked to Expired Entitlements`,
      'Open cases are still linked to entitlement records whose contracts have expired. SLA milestones are counting against terms that are no longer valid.',
      'Immediately review these cases. Remove or replace entitlement links where contracts have ended. Escalate to the account team if renewal is pending.',
      { count: data.openCasesExpiredEntitlementCount }));
  }

  // ── Agent Efficiency ──────────────────────────────────────────────────────────

  // AE-1: Zero Quick Texts (AHT gap)
  const quickTexts = data.quickTexts || [];
  if (quickTexts.length === 0 && data.queues.length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'No Active Quick Texts Configured',
      'Zero active Quick Texts means all agent responses are typed freeform — inconsistent language, higher AHT, and no foundation for Einstein Reply Recommendations. Salesforce positions Quick Texts as a baseline AHT reduction tool for any Service Cloud org.',
      'Create Quick Texts for the top 20 most common agent responses (greetings, holds, closings, standard resolutions). Organize by Channel and Category for easy discovery in the console.',
      {}));
  } else if (data.staleQuickTextCount > 0 && (data.staleQuickTextCount / Math.max(quickTexts.length, 1)) > 0.5) {
    items.push(createDebtItem('serviceCloud', 'low',
      `${data.staleQuickTextCount} Quick Texts Not Updated in 12+ Months`,
      'More than half of active Quick Texts have not been updated in over a year. Stale Quick Texts may contain outdated product names, discontinued processes, or incorrect policy language.',
      'Review all Quick Texts annually. Archive outdated entries. Assign a Quick Text owner in each support team responsible for quarterly reviews.',
      { count: data.staleQuickTextCount }));
  }

  // AE-2: Unresolved ContactRequest records > 24h old
  const openContactRequests = data.openContactRequests || [];
  if (openContactRequests.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${openContactRequests.length} Callback Request${openContactRequests.length !== 1 ? 's' : ''} Unresolved After 24+ Hours`,
      'ContactRequest records in non-Completed status after 24 hours represent customers who requested a callback and received none. The automation that should create a Case or Task from these requests is missing or broken.',
      'Create a Flow triggered on ContactRequest insert to generate a Case or Task. Assign it to the appropriate service queue. Alert supervisors when ContactRequests age beyond 4 hours without action.',
      { records: openContactRequests.slice(0, 50).map((cr: any) => ({ name: cr.PreferredChannel || 'Unknown channel', detail: `Created: ${cr.CreatedDate ? new Date(cr.CreatedDate).toLocaleDateString() : 'unknown'}` })) }));
  }

  // ── Channel Coverage Gaps ─────────────────────────────────────────────────────

  // CC-1: MessagingSession ended with zero agent messages
  if ((data.zeroAgentSessionCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.zeroAgentSessionCount} Messaging Sessions Ended With No Agent Response (Last 30 Days)`,
      'Messaging sessions where customers sent messages but received zero agent replies represent abandoned conversations — customers reached out and were ignored. This indicates bot handoff failures or understaffed queues.',
      'Review MessagingSession records with AgentMessageCount = 0. Test all bot-to-agent escalation paths. Ensure queues routing Messaging work have active agents during operating hours.',
      { count: data.zeroAgentSessionCount }));
  }

  // CC-2: Live chat transcripts with no Case link
  if ((data.unlinkedTranscriptCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.unlinkedTranscriptCount} Completed Chat Transcripts With No Linked Case (Last 30 Days)`,
      'Chat conversations that ended without creating a case have no record in contact history — CSAT surveys cannot be sent, Knowledge deflection cannot be measured, and the interaction is invisible to account teams.',
      'Configure a flow or post-chat survey that creates a Case for every completed chat. Set CaseId on the LiveChatTranscript via a flow triggered on transcript completion.',
      { count: data.unlinkedTranscriptCount }));
  }

  // CC-3: Inbound social posts with no Case
  if ((data.unlinkedSocialPostCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.unlinkedSocialPostCount} Inbound Social Posts With No Linked Case (Last 30 Days)`,
      'Social mentions or DMs received but never converted to a case mean customers who reached out via social channels received no response — a channel coverage gap with direct CSAT and reputational risk.',
      'Review Social Customer Service triage workflows. Ensure all inbound social contacts trigger a case creation rule or manual review queue. Unlinked SocialPosts should be a supervisor alert.',
      { count: data.unlinkedSocialPostCount }));
  }

  // CC-4: No CaseTeamTemplates for multi-party cases
  if ((data.caseTeamTemplates || []).length === 0 && data.queues.length > 5) {
    items.push(createDebtItem('serviceCloud', 'low',
      'No Case Team Templates Configured',
      'No CaseTeamTemplates exist. Complex multi-party cases (escalations, enterprise accounts, cross-functional investigations) have no predefined collaboration structure — team members must be added ad-hoc, role-based visibility cannot be enforced.',
      'Create Case Team Templates in Setup → Cases → Case Teams for common escalation patterns (e.g., "Billing + Technical + Manager"). Add templates as a quick action on high-priority case record types.',
      {}));
  }

  // ── Entitlement deep checks ───────────────────────────────────────────────────

  const orphanedEntitlements = data.orphanedEntitlements || [];
  if (orphanedEntitlements.length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${orphanedEntitlements.length} Active Entitlement${orphanedEntitlements.length !== 1 ? 's' : ''} Never Linked to Any Case`,
      'These active entitlements have never had a case associated. They may represent contracts imported without operationalisation, or customers entitled to support who have never logged a case — both inflate capacity figures and pollute SLA reporting.',
      'Audit orphaned entitlements. Confirm whether they represent active contracts. Deactivate or delete entitlements for expired or unused contracts.',
      { records: orphanedEntitlements.slice(0, 50).map((e: any) => ({ name: e.Name, detail: e.Account?.Name || e.AccountId || 'No Account' })) }
    ));
  }

  if ((data.multiEntitlementCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.multiEntitlementCaseCount} Cases Linked to Multiple Entitlements`,
      'Cases with multiple entitlement associations create SLA ambiguity — only the Case.EntitlementId field drives milestone tracking, but multiple CaseEntitlement records suggest automated entitlement assignment rules are over-associating entitlements.',
      'Review CaseEntitlement assignment rules. Ensure only the primary applicable entitlement is attached to each case. Clean up duplicate CaseEntitlement junction records.',
      { count: data.multiEntitlementCaseCount }
    ));
  }

  const bhNoHolidays = data.bhNoHolidays || [];
  if (bhNoHolidays.length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${bhNoHolidays.length} Business Hours Record${bhNoHolidays.length !== 1 ? 's' : ''} Exclude Weekends but Have No Holiday Exceptions`,
      'Business hours records with Mon–Fri schedules but no Holiday records will run SLA milestone timers on public holidays, causing false violations and breach of customer SLA commitments.',
      'Add Holiday records via Setup → Business Hours → Holidays. Assign relevant holidays to each BusinessHours record used in active entitlement processes.',
      { records: bhNoHolidays.map((bh: any) => ({ name: bh.Name, detail: bh.IsDefault ? 'Default business hours' : '' })) }
    ));
  }

  const suspectTriggers = data.suspectMilestoneTriggers || [];
  if (suspectTriggers.length > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${suspectTriggers.length} Entitlement Milestone${suspectTriggers.length !== 1 ? 's' : ''} With Target Time of 5 Minutes or Less`,
      'Milestone target times of 5 minutes or less are almost certainly configuration errors — these milestones will be violated immediately after case creation and generate a constant stream of false violations that desensitise agents to real SLA breaches.',
      'Review entitlement process milestones with near-zero TimeTrigger values. Set realistic target times aligned to your SLA commitments (e.g., First Response = 60 minutes, Resolution = 8 hours).',
      { records: suspectTriggers.map((m: any) => ({ name: m.Name, detail: `Process: ${m.SlaProcess?.Name || m.SlaProcessId} — ${m.TimeTrigger} min` })) }
    ));
  }

  if ((data.duplicateMilestoneTriggerCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.duplicateMilestoneTriggerCount} Entitlement Processes Have Milestones With Duplicate Target Times`,
      'Multiple milestones within the same entitlement process sharing identical TimeTrigger values produce non-deterministic sequencing and simultaneous violations, making SLA reporting unreliable.',
      'Review entitlement process milestones with duplicate TimeTrigger values. Each milestone within a process should have a unique, progressively increasing target time.',
      { count: data.duplicateMilestoneTriggerCount }
    ));
  }

  // ── Knowledge deep checks ─────────────────────────────────────────────────────

  if ((data.legacyChannelArticleCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'low',
      `${data.legacyChannelArticleCount} Published Articles Still Visible in Legacy Customer Self-Service Portal Channel`,
      'Articles marked visible in the legacy Customer Self-Service Portal (IsVisibleInCsp) channel are configured for a deprecated portal type. This flag adds no value for orgs using Experience Cloud and may expose articles to unintended legacy portals.',
      'Audit IsVisibleInCsp visibility on all published articles. Remove CSP visibility where the org uses Experience Cloud instead of the legacy Self-Service portal.',
      { count: data.legacyChannelArticleCount }
    ));
  }

  const publishedCount = data.publishedArticleCount || 0;
  if (publishedCount > 10 && (data.promotedSearchTermCount || 0) === 0 && (data.synonymDictCount || 0) === 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'Knowledge Search Not Optimized — No Promoted Terms or Synonym Groups Configured',
      'The org has a published Knowledge library but zero promoted search terms (SearchPromotionRule) and zero synonym groups. High-value deflection articles will not surface for variations in customer search terminology, reducing deflection rates.',
      'Configure promoted search terms in Setup → Knowledge → Promoted Search Terms for top-category articles. Add synonym groups in Setup → Knowledge → Synonyms for common terminology variants (e.g., "invoice" = "bill" = "receipt").',
      {}
    ));
  }

  const dupTitles = data.duplicateArticleTitles || [];
  if (dupTitles.length > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${dupTitles.length} Duplicate Published Article Title${dupTitles.length !== 1 ? 's' : ''} Found`,
      'Multiple published articles share the same title. Duplicate titles create agent confusion during search, make it impossible to determine the authoritative version, and indicate articles are being duplicated instead of versioned.',
      'Consolidate duplicate articles. Archive or delete older versions. Use Knowledge article versioning (Archive + New Draft) rather than creating new articles for updates.',
      { records: dupTitles.slice(0, 30).map((t: any) => ({ name: t.Title, detail: `${t.expr0} copies` })) }
    ));
  }

  if ((data.articlesNoSummaryCount || 0) > 0 && publishedCount > 0) {
    const pct = Math.round(((data.articlesNoSummaryCount || 0) / publishedCount) * 100);
    items.push(createDebtItem('serviceCloud', 'low',
      `${data.articlesNoSummaryCount} Published Articles Have No Summary (${pct}% of library)`,
      'Articles without a Summary field produce poor search result snippets in the Lightning console, help centers, and Einstein Search — reducing agent and customer ability to identify relevant content before opening the article.',
      'Add Summary text to all published articles. Aim for 1–2 sentences describing the article\'s content and the scenario it addresses.',
      { count: data.articlesNoSummaryCount }
    ));
  }

  if (publishedCount > 20 && (data.totalCaseArticleCount || 0) === 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'No Knowledge Articles Have Been Attached to Any Case (Zero Deflection Evidence)',
      'A published Knowledge library exists but no CaseArticle records indicate agents are not using Knowledge in case resolution. This may signal poor Knowledge search configuration, irrelevant content, or agents bypassing the Knowledge base.',
      'Review Knowledge search configuration and article visibility settings. Enable the Knowledge component on case record pages. Measure article attachment rates and train agents on Knowledge usage.',
      { count: publishedCount }
    ));
  }

  // ── Case deep checks ──────────────────────────────────────────────────────────

  if ((data.orphanedCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.orphanedCaseCount} Open Cases With No Contact and No Account`,
      'Open cases with neither a Contact nor an Account cannot trigger entitlement lookups, are excluded from 360-degree account views, and cannot be routed by assignment rules that rely on account/contact relationships.',
      'Investigate the source creating these cases (web forms, API integrations, bulk imports). Add validation rules or flow checks to require Contact or Account on case creation.',
      { count: data.orphanedCaseCount }
    ));
  }

  if ((data.noPriorityCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.noPriorityCaseCount} Open Cases With No Priority Set`,
      'Cases without a Priority bypass priority-based escalation rules entirely — potentially critical issues are never automatically escalated. Priority is also required for most SLA milestone criteria.',
      'Add a validation rule or default value that sets Priority on all new cases. Update assignment rule entries to set Priority based on case origin or contact tier.',
      { count: data.noPriorityCaseCount }
    ));
  }

  if ((data.noOriginCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.noOriginCaseCount} Open Cases With No Origin (Unknown Channel)`,
      'Cases with no Origin value are invisible to channel-specific reports, cannot be routed by origin-based assignment rules, and indicate gaps in case creation flows — likely programmatic creation or data imports bypassing standard capture.',
      'Add Origin as a required field on all case creation entry points. Set a default origin value in each case creation flow, web-to-case form, and email-to-case routing address.',
      { count: data.noOriginCaseCount }
    ));
  }

  if ((data.veryOldCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.veryOldCaseCount} Open Cases Older Than 90 Days`,
      'Cases open for 90+ days represent chronic resolution failures — stalled escalations, abandoned work, or cases that were never properly closed. These pollute queue metrics and inflate open-case counts in dashboards.',
      'Run an aged case review with team leads. Close cases that are resolved but not formally closed. Establish an escalation rule that fires when cases exceed 30 days open without modification.',
      { count: data.veryOldCaseCount }
    ));
  }

  if ((data.noDescCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'low',
      `${data.noDescCaseCount} Open Cases With No Description`,
      'Cases without a Description have no recorded narrative of the issue. This forces agents to rely on comments or email threads, makes Einstein Case Classification impossible, and prevents keyword-based routing and Knowledge deflection.',
      'Add Description as a required field on case creation flows and web-to-case forms. For cases already missing descriptions, triage and update the top open cases.',
      { count: data.noDescCaseCount }
    ));
  }

  if ((data.userOwnedCaseCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.userOwnedCaseCount} Open Cases Owned by Individual Users (Not Queues)`,
      'Cases assigned directly to users cannot be redistributed by Omnichannel capacity management, cannot be picked up by coverage agents during absence, and create single-agent bottlenecks. Salesforce routing best practices require queue-based case ownership.',
      'Review assignment rules and ensure cases are routed to queues. For cases currently owned by users, reassign to appropriate queues. Use personal queue worklists only as a temporary holding pattern.',
      { count: data.userOwnedCaseCount }
    ));
  }

  // ── Other Service Cloud capabilities ─────────────────────────────────────────

  if ((data.openIncidents || []).length > 0 && (data.incidentsNoRelatedItemCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.incidentsNoRelatedItemCount} Open Incident${data.incidentsNoRelatedItemCount !== 1 ? 's' : ''} With No Related Items`,
      'Incident Management is in use but active incidents have no IncidentRelatedItem records — no impacted cases or assets are linked. These incidents have no defined scope and cannot drive impact-based prioritization or mass case updates.',
      'For each open incident, link all impacted cases, assets, or accounts via the IncidentRelatedItem junction. This enables impact count reporting and mass status updates to affected customers.',
      { records: (data.openIncidents || []).slice(0, 30).map((i: any) => ({ name: i.IncidentNumber || i.Id, detail: i.Subject || '' })) }
    ));
  }

  const staleSwarms = data.staleSwarms || [];
  if (staleSwarms.length > 0) {
    items.push(createDebtItem('serviceCloud', 'low',
      `${staleSwarms.length} Open Swarm${staleSwarms.length !== 1 ? 's' : ''} With No Activity in 14+ Days`,
      'Open swarms not updated in over two weeks represent either forgotten escalations or resolved issues where the swarm was never closed. Ghost swarms generate unnecessary reminder notifications and pollute swarming dashboards.',
      'Review stale swarms and close those where the underlying case is resolved. Add a flow that auto-closes swarms when the associated case is closed.',
      { records: staleSwarms.slice(0, 30).map((s: any) => ({ name: s.Name || s.Id, detail: s.Subject || '' })) }
    ));
  }

  if ((data.unlinkedWorkOrderCount || 0) > 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      `${data.unlinkedWorkOrderCount} Open Work Order${data.unlinkedWorkOrderCount !== 1 ? 's' : ''} With No Case and No Asset`,
      'Work orders with neither a Case nor an Asset link have no service context — they are excluded from asset service history, cannot be tracked against case resolution, and are invisible to FSL scheduling optimization.',
      'Update work order creation flows to always populate CaseId or AssetId. Review existing unlinked work orders and manually associate them with the correct case or asset.',
      { count: data.unlinkedWorkOrderCount }
    ));
  }

  if ((data.activeSurveys || []).length > 0 && (data.surveyResponseCount || 0) === 0) {
    items.push(createDebtItem('serviceCloud', 'medium',
      'Active CSAT Surveys Configured but No Survey Responses Received',
      'Feedback Management surveys are active but have zero responses. Survey invitations are either not being sent, the delivery mechanism is misconfigured, or the survey link in outbound emails is broken.',
      'Review Survey Invitation records and the flow/process sending invitations. Test the survey delivery path end-to-end. Confirm survey links are included in post-case closure email templates.',
      { count: (data.activeSurveys || []).length }
    ));
  }

  if ((data.voiceCallsTotalCount || 0) > 0 && (data.voiceCallsNoCaseCount || 0) > 0) {
    const pct = Math.round(((data.voiceCallsNoCaseCount || 0) / (data.voiceCallsTotalCount || 1)) * 100);
    items.push(createDebtItem('serviceCloud', 'high',
      `${data.voiceCallsNoCaseCount} Completed Voice Calls With No Linked Case (${pct}% of calls last 30 days)`,
      'Completed VoiceCall records with no CaseId mean agents are ending calls without completing the post-call wrap-up flow. These interactions have no case history, no CSAT survey eligibility, and no contact timeline record.',
      'Review the Service Cloud Voice post-call flow configuration. Ensure the wrap-up flow creates and links a case before the call is marked completed. Train agents on wrap-up procedures.',
      { count: data.voiceCallsNoCaseCount }
    ));
  }

  // Cases not linked to an Asset record
  if ((data.casesNoAssetLinkCount || 0) > 50) {
    items.push(createDebtItem('serviceCloud', 'low',
      `${data.casesNoAssetLinkCount} Open Cases Not Linked to an Asset Record`,
      'A high number of open cases have no Asset linked. Cases without an Asset association cannot drive asset service history, warranty entitlement lookups, or Field Service scheduling — limiting product reliability insights and support quality for products.',
      'Encourage agents to link cases to the relevant Asset when the case relates to a specific product instance. Review case creation flows and web-to-case forms to see if Asset lookup can be pre-populated from the contact or account.',
      { count: data.casesNoAssetLinkCount }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Service Cloud',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessSharingSecurity(data: SharingSecurityData): CategoryScore {
  const items: DebtItem[] = [];

  // Public OWD — objects with Public Read/Write or Public Read/Write/Transfer that admins can actually
  // change in Setup → Security → Sharing Settings.
  //
  // Standard objects: Salesforce controls OWD for most of them (Task, Event, ContentDocument, FeedItem,
  // EmailMessage, etc. are PRW by design and cannot be changed). Only count standard objects from the
  // known-configurable whitelist that appears in the Sharing Settings UI.
  //
  // Custom objects (Object__c, no namespace prefix): OWD is always admin-configurable.
  //
  // Managed-package custom objects (Namespace__Object__c — 3 segments when split by '__'):
  // excluded because they are managed and their OWD is set by the package author.
  const STANDARD_OWD_OBJECTS = new Set([
    'Account', 'Asset', 'Campaign', 'Case', 'CaseComment', 'Contact', 'Contract',
    'Document',
    'Entitlement', 'Idea', 'IdeaComment',
    'Lead', 'LiveChatTranscript',
    'Macro', 'MessagingSession',
    'Opportunity', 'Order', 'OrderItem',
    'Pricebook2', 'Product2',
    'Question', 'Quote', 'QuoteLineItem', 'Reply',
    'ReturnOrder', 'ReturnOrderLineItem',
    'ServiceAppointment', 'ServiceContract', 'ServiceResource', 'ServiceTerritory', 'Shift',
    'Solution',
    'User',
    'WorkOrder', 'WorkOrderLineItem',
  ]);

  const isConfigurableOwd = (name: string): boolean => {
    const parts = name.split('__');
    if (parts.length >= 3) return false; // managed package object (Namespace__Object__c or similar)
    if (name.endsWith('__c')) return true; // first-party custom object — always configurable
    return STANDARD_OWD_OBJECTS.has(name); // standard object — only if in the known-configurable list
  };

  const configurable = data.owdSettings.filter((obj: any) => isConfigurableOwd(obj.QualifiedApiName || ''));

  // ── Internal OWD ──────────────────────────────────────────────────────────────
  const internalPRW = configurable.filter((obj: any) =>
    obj.InternalSharingModel === 'ReadWrite' || obj.InternalSharingModel === 'ReadWriteTransfer'
  );
  if (internalPRW.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'critical',
      `${internalPRW.length} Objects with Internal Public Read/Write OWD`,
      'Objects with Internal Public Read/Write OWD expose all records to every internal user, violating least-privilege. Any internal user can read and edit every record on these objects regardless of role or profile.',
      'Change Internal OWD to Private or Public Read Only in Setup → Security → Sharing Settings. Use sharing rules or role hierarchy to re-open access as needed.',
      { records: internalPRW.map((o: any) => ({ name: o.QualifiedApiName, detail: `Internal: ${o.InternalSharingModel}` })) }
    ));
  }

  const internalReadOnly = configurable.filter((obj: any) => obj.InternalSharingModel === 'Read');
  if (internalReadOnly.length > 5) {
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      `${internalReadOnly.length} Objects with Internal Public Read Only OWD`,
      'Public Read Only OWD means every internal user can view all records on these objects. Evaluate whether broad read access is appropriate for each object.',
      'Review each object and tighten Internal OWD to Private where record-level visibility control is needed.',
      { records: internalReadOnly.map((o: any) => ({ name: o.QualifiedApiName, detail: `Internal: ${o.InternalSharingModel}` })) }
    ));
  }

  // ── External OWD (Experience Cloud / portal / guest users) ───────────────────
  // External OWD is evaluated independently of Internal OWD. Salesforce enforces at the
  // platform level that External cannot exceed Internal, so both can legitimately be
  // ReadWrite (e.g. Account in many orgs). Checking "more permissive than internal" is
  // therefore wrong — it would suppress valid findings where both are equally open.
  // We flag on the External value alone: ReadWrite/ReadWriteTransfer is always a risk for
  // external users; Read is a medium risk. Only skip objects where ExternalSharingModel is
  // null or ControlledByParent (not independently configurable).
  const hasExperienceCloud = (data.guestAccessObjects || []).length > 0;

  // Objects where external users (guest, portal, community) can create/edit all records
  const externalPRW = configurable.filter((obj: any) =>
    obj.ExternalSharingModel === 'ReadWrite' || obj.ExternalSharingModel === 'ReadWriteTransfer'
  );
  if (externalPRW.length > 0) {
    const context = hasExperienceCloud
      ? 'Experience Cloud sites are active — external users (guest, portal, community members) can read and edit every record on these objects.'
      : 'No active Experience Cloud site detected, but External OWD is already open. Enabling a site would immediately expose all records on these objects to external users.';
    items.push(createDebtItem(
      'sharingSecurity',
      'critical',
      `${externalPRW.length} Objects with External Public Read/Write OWD`,
      `External OWD controls record access for Experience Cloud guest users, portal users, and community members. ${context}`,
      'Change External OWD to Private in Setup → Security → Sharing Settings. Use sharing sets or guest user sharing rules to grant targeted access where needed.',
      { records: externalPRW.map((o: any) => ({ name: o.QualifiedApiName, detail: `External: ${o.ExternalSharingModel} | Internal: ${o.InternalSharingModel}` })) }
    ));
  }

  // Objects where external users can read all records
  const externalReadOnly = configurable.filter((obj: any) =>
    obj.ExternalSharingModel === 'Read'
  );
  if (externalReadOnly.length > 0) {
    const context = hasExperienceCloud
      ? 'Experience Cloud sites are active — all external users can view every record on these objects.'
      : 'No active Experience Cloud site detected, but External OWD is set to Public Read Only. Enabling a site would expose these records to external users.';
    items.push(createDebtItem(
      'sharingSecurity',
      hasExperienceCloud ? 'high' : 'medium',
      `${externalReadOnly.length} Objects with External Public Read Only OWD`,
      `These objects allow Experience Cloud guest users, portal users, and community members to view all records. ${context}`,
      'Review each object in Setup → Security → Sharing Settings. Set External OWD to Private for objects containing sensitive data. Use sharing sets to grant record-level access to specific external users.',
      { records: externalReadOnly.map((o: any) => ({ name: o.QualifiedApiName, detail: `External: ${o.ExternalSharingModel} | Internal: ${o.InternalSharingModel}` })) }
    ));
  }

  // Too many profiles — difficult to maintain
  if (data.profiles.length > 20) {
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      `${data.profiles.length} Profiles Configured`,
      'Large numbers of profiles are difficult to maintain and audit for excess permissions.',
      'Consolidate to a minimal set of profiles. Use Permission Sets and Permission Set Groups for additive permissions.',
      { count: data.profiles.length }
    ));
  }

  // Permission Sets without descriptions
  const undocumentedPS = data.permissionSets.filter(
    (ps: any) => !ps.Description || ps.Description.trim() === ''
  );
  if (undocumentedPS.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'low',
      `${undocumentedPS.length} Permission Sets Without Descriptions`,
      'Undocumented permission sets make access reviews and audits error-prone.',
      'Add descriptions explaining what business role or use case each permission set serves.',
      { count: undocumentedPS.length }
    ));
  }

  // Excessive sharing rules (complexity risk)
  if (data.sharingRules.length > 50) {
    items.push(createDebtItem(
      'sharingSecurity',
      'high',
      `${data.sharingRules.length} Sharing Rules Configured`,
      'A high number of sharing rules indicates complex access patterns that are hard to audit.',
      'Review sharing rules for redundancy. Prefer role hierarchy and OWD adjustments over rules.',
      { count: data.sharingRules.length }
    ));
  }

  // API user checks
  const apiUsers = data.apiUsers || {};
  const allUsers: any[] = apiUsers.all || [];
  const integrationUsers: any[] = apiUsers.integrationUsers || [];
  const staleUsers: any[] = apiUsers.staleUsers || [];
  const broadPermUsers: any[] = apiUsers.broadPermUsers || [];

  // Users with Modify All Data (excluding System Administrator profile — that's expected)
  // Includes users who have MAD via a non-SysAdmin profile OR via a permission set
  if (broadPermUsers.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'critical',
      `${broadPermUsers.length} Non-Admin Users with Modify All Data`,
      'Modify All Data grants unrestricted write access to every record in the org. Non-admin users (via profile or permission set) should never hold this permission.',
      'Remove Modify All Data from all non-System-Administrator profiles and permission sets. Use granular object-level permissions instead.',
      { records: broadPermUsers.map((u:any) => ({ name: u.Name, detail: `${u.Username} · ${u.Profile?.Name}` })) }
    ));
  }

  // Stale active users — no login in 90+ days
  if (staleUsers.length > 0) {
    const neverLoggedIn = staleUsers.filter((u: any) => !u.LastLoginDate);
    items.push(createDebtItem(
      'sharingSecurity',
      staleUsers.length > 20 ? 'high' : 'medium',
      `${staleUsers.length} Active Users Inactive for 90+ Days`,
      `${neverLoggedIn.length} have never logged in. Stale accounts are a common attack vector for credential stuffing.`,
      'Deactivate users who have not logged in within 90 days. Implement an offboarding process.',
      { records: staleUsers.map((u:any) => ({ name: u.Name, detail: `Last login: ${u.LastLoginDate ? new Date(u.LastLoginDate).toLocaleDateString() : 'Never'} · ${u.Profile?.Name}` })) }
    ));
  }

  // Integration/service account users with no IP restrictions
  if (integrationUsers.length > 0) {
    const profilesWithRanges = new Set((data.loginIpRanges || []).map((r: any) => r.ProfileId));
    const unrestrictedIntUsers = integrationUsers.filter(
      (u: any) => !profilesWithRanges.has(u.Profile?.Id || '')
    );
    if (unrestrictedIntUsers.length > 0) {
      items.push(createDebtItem(
        'sharingSecurity',
        'high',
        `${unrestrictedIntUsers.length} Integration/API User${unrestrictedIntUsers.length !== 1 ? 's' : ''} Without IP Restrictions`,
        `${unrestrictedIntUsers.length} service account user${unrestrictedIntUsers.length !== 1 ? 's' : ''} with API-style profile names have no login IP restrictions on their profile. This allows API access from any IP address.`,
        'Restrict integration user profiles to trusted IP ranges. Use Named Credentials instead of user credentials for callouts.',
        { records: unrestrictedIntUsers.map((u:any) => ({ name: u.Name, detail: `${u.Username} · ${u.Profile?.Name}` })) }
      ));
    }
  }

  // Active users with no login IP range on their profile
  const profilesWithIpRanges = new Set((data.loginIpRanges || []).map((r: any) => r.ProfileId));
  const profilesWithoutRestrictions = (data.profiles || []).filter(
    (p: any) => p.UserType === 'Standard' && !profilesWithIpRanges.has(p.Id)
  );
  if (profilesWithoutRestrictions.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      `${profilesWithoutRestrictions.length} Standard Profiles Without Login IP Restrictions`,
      'Profiles with no IP range restrictions allow logins from any location, increasing brute-force and phishing exposure.',
      'Add trusted IP ranges to profiles, or enforce MFA as a compensating control for all unrestricted profiles.',
      { records: profilesWithoutRestrictions.map((p:any) => ({ name: p.Name })) }
    ));
  }

  // MFA: users not enrolled
  // Skip individual enrollment check when org-level MFA enforcement is active —
  // Salesforce challenges all UI users at login regardless of TwoFactorInfo records,
  // so the absence of a TwoFactorInfo record does not mean MFA is not in use.
  const orgMfaEnforced = !!(data as any).orgMfaEnforced;
  const isSandboxOrg = !!(data as any).isSandbox;
  const enrolledIds = new Set(data.mfaEnrolledUserIds || []);
  const unenrolledUsers = allUsers.filter((u: any) => !enrolledIds.has(u.Id));
  if (!orgMfaEnforced && allUsers.length > 0 && unenrolledUsers.length > 0) {
    const unenrolledPct = Math.round((unenrolledUsers.length / allUsers.length) * 100);
    // In sandboxes MFA is typically not enforced by Salesforce and enrollment state
    // does not reflect production. When MFA is managed by SSO/IdP (Okta, Entra ID, etc.),
    // TwoFactorInfo records are absent even though MFA is active — reduce severity in both cases.
    const sandboxNote = isSandboxOrg
      ? ' This is a sandbox org — MFA enrollment state here may not reflect production. If MFA is handled via SSO/Identity Provider, TwoFactorInfo records will be empty even when MFA is active.'
      : ' Note: if MFA is enforced via SSO/Identity Provider (Okta, Entra ID, etc.), TwoFactorInfo records will be empty even when MFA is active — verify MFA is enforced at the IdP level.';
    items.push(createDebtItem(
      'sharingSecurity',
      isSandboxOrg ? 'low' : (unenrolledPct > 50 ? 'critical' : unenrolledPct > 20 ? 'high' : 'medium'),
      `${unenrolledUsers.length} Active Users Not Enrolled in MFA (${unenrolledPct}%)`,
      `${unenrolledUsers.length} of ${allUsers.length} active standard users have no Salesforce MFA method (TwoFactorInfo) registered.${sandboxNote}`,
      'Enable MFA enforcement in Setup > Identity > MFA for UI Logins. Use Salesforce Authenticator or TOTP. Track enrollment via the Identity Verification report.',
      { records: unenrolledUsers.map((u:any) => ({ name: u.Name, detail: `${u.Username} · Last login: ${u.LastLoginDate ? new Date(u.LastLoginDate).toLocaleDateString() : 'Never'}` })) }
    ));
  }

  // Security Health Check score
  if (data.securityHealthCheck) {
    const shcScore = data.securityHealthCheck.Score;
    if (shcScore !== null && shcScore !== undefined) {
      if (shcScore < 75) {
        const shcSeverity = shcScore < 50 ? 'critical' : 'high';
        const shcDesc = shcScore < 50
          ? 'Salesforce Security Health Check is critically low. Multiple built-in security baselines are failing.'
          : 'Security Health Check is below the recommended threshold. Several security baselines are not met.';
        items.push(createDebtItem(
          'sharingSecurity',
          shcSeverity,
          `Security Health Check Score: ${shcScore}/100`,
          shcDesc,
          'Open Setup → Security → Health Check and resolve all High risk findings. Aim for a score above 80.',
          { score: shcScore }
        ));
      }
    }
  }

  // Active OAuth sessions (connected apps holding live tokens)
  if (data.activeOauthTokens.length > 100) {
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      `${data.activeOauthTokens.length} Active OAuth Access Tokens`,
      'A high volume of active OAuth tokens from connected apps increases the attack surface if any token is compromised.',
      'Audit connected apps in Setup. Revoke unused OAuth tokens. Set short token expiry windows on sensitive connected apps.',
      { count: data.activeOauthTokens.length }
    ));
  }

  // Sessions without MFA step-up (standard assurance level)
  const orgMfaEnforcedForSessions = !!(data as any).orgMfaEnforced;
  if (data.lowSecuritySessions.length > 20 && !orgMfaEnforcedForSessions) {
    const uniqueUsers = new Set(data.lowSecuritySessions.map((s: any) => s.UserId));
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      `${uniqueUsers.size} Users with Standard-Assurance Sessions (No MFA Step-Up)`,
      'These active sessions were authenticated without a high-assurance MFA challenge. Sensitive operations should require step-up auth.',
      'Configure Session Security Level policies in Setup to require High Assurance for sensitive permissions and connected apps.',
      { records: data.lowSecuritySessions.map((s:any) => ({ name: s.User?.Name || s.UserId, detail: s.LoginType })) }
    ));
  }

  // Users with passwords that never expire
  if (data.usersPasswordNeverExpires.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'high',
      `${data.usersPasswordNeverExpires.length} Users with Passwords That Never Expire`,
      'Non-expiring passwords increase the window of exposure if credentials are compromised.',
      'Remove the "Password Never Expires" permission from all profiles. Set org-wide password expiry to 90 days or less.',
      { records: data.usersPasswordNeverExpires.map((u:any) => ({ name: u.Name, detail: `${u.Username} · ${u.Profile?.Name}` })) }
    ));
  }

  // Active guest user sites (public-facing access)
  const activeSites = (data.guestAccessObjects || []).filter((s: any) => s.Status === 'Active');
  if (activeSites.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'high',
      `${activeSites.length} Active Sites with Guest User Access`,
      'Each active site exposes a guest user profile that can access org data without authentication. Guest profiles are a frequent source of data exposure.',
      'Audit guest user profile permissions for each site. Ensure OWD for sensitive objects is Private. Review guest-accessible Apex and Flows.',
      { records: activeSites.map((s:any) => ({ name: s.Name, detail: s.GuestUser?.Name || 'Guest User' })) }
    ));
  }

  // Phishing-resistant MFA for privileged users (active enforcement May 2026)
  const privilegedPermSets = (data.privilegedPermSets || []);
  if (privilegedPermSets.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'high',
      `${privilegedPermSets.length} Permission Set${privilegedPermSets.length !== 1 ? 's' : ''} Grant Privileged Access — Phishing-Resistant MFA Required`,
      `Salesforce now requires phishing-resistant MFA (hardware keys or passkeys) for users with System Administrator, Modify All Data, View All Data, Customize Application, or Author Apex permissions. ${privilegedPermSets.length} custom permission set${privilegedPermSets.length !== 1 ? 's' : ''} grant these elevated privileges.`,
      'Enforce phishing-resistant MFA (FIDO2 hardware keys or passkeys) for all users assigned these permission sets. Standard MFA (authenticator app) is no longer sufficient for privileged users.',
      { records: privilegedPermSets.slice(0, 50).map((p: any) => ({ name: p.Name, detail: 'Grants privileged permissions — phishing-resistant MFA required (enforced May 2026)' })) }
    ));
  }

  // Async Sharing Recalculation Release Update — enforced Spring '27
  if (data.asyncSharingUpdateActive === false) {
    items.push(createDebtItem(
      'sharingSecurity',
      'medium',
      'Async Sharing Recalculation Release Update Not Activated',
      'The Asynchronous Sharing Recalculation Release Update is available in Spring \'26 and enforced in Spring \'27. Apex and Flows relying on synchronous sharing recalculation after role/group changes will break when enforced.',
      'Enable the Asynchronous Sharing Recalculation Release Update in Setup → Release Updates and test Apex classes and Flows that modify role hierarchy, group membership, or sharing rules.',
      {}
    ));
  }

  // Guest user profiles with Case read access — Service Cloud data exposure risk
  const caseGuestProfiles = (data.caseGuestProfiles || []);
  if (caseGuestProfiles.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity',
      'critical',
      `${caseGuestProfiles.length} Guest Profile${caseGuestProfiles.length !== 1 ? 's' : ''} with Case Read Access — Unauthenticated Data Exposure`,
      `${caseGuestProfiles.length} guest user profile${caseGuestProfiles.length !== 1 ? 's' : ''} have Read access to the Case object. Unauthenticated site visitors can query and view case records — including customer support history, account details, and email threads — without logging in.`,
      'Remove Case Read access from all guest user profiles in Setup → Sites → Guest User Profile. Ensure Case OWD is set to Private. Use authenticated Experience Cloud portals if customers need case visibility.',
      { records: caseGuestProfiles.slice(0, 20).map((p: any) => ({ name: (p.Parent && p.Parent.Name) || p.Id, detail: `Guest profile with Case Read${p.PermissionsEdit ? ' + Edit' : ''} access` })) }
    ));
  }

  // Permission Set Groups not adopted — users getting permissions via individual PSs
  if ((data.permissionSetGroupCount || 0) === 0 && data.permissionSets.length > 5) {
    items.push(createDebtItem(
      'sharingSecurity', 'medium',
      'Permission Set Groups Not in Use — Access Management is Ungrouped',
      'No Permission Set Groups (PSGs) are configured. PSGs allow logical grouping of permission sets for roles, simplifying assignment, revocation, and audit. Without PSGs, access management is done by individually assigning permission sets, which is error-prone at scale.',
      'Create Permission Set Groups in Setup → Permission Set Groups for each business role (e.g., "Service Agent", "Sales Rep"). Assign PSGs to users instead of individual permission sets.',
      {}
    ));
  }

  // Users with excessive permission sets (>10)
  const usersWithExcessivePSets = data.usersWithExcessivePermSets || [];
  if (usersWithExcessivePSets.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'medium',
      `${usersWithExcessivePSets.length} User${usersWithExcessivePSets.length !== 1 ? 's' : ''} Assigned 10+ Custom Permission Sets`,
      'Users with many individual permission sets are difficult to audit for least-privilege compliance. Excessive PS assignments often indicate accumulated permissions over time without periodic review.',
      'Review users with >10 permission sets. Consolidate into Permission Set Groups. Conduct a quarterly access review to remove permissions no longer required.',
      { count: usersWithExcessivePSets.length }
    ));
  }

  // Cloned System Administrator profiles
  const clonedSysAdminProfiles = data.clonedSysAdminProfiles || [];
  if (clonedSysAdminProfiles.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'critical',
      `${clonedSysAdminProfiles.length} Cloned System Administrator Profile${clonedSysAdminProfiles.length !== 1 ? 's' : ''} Detected`,
      `Cloned System Administrator profiles grant the same elevated permissions as the standard System Administrator profile but bypass the standard profile monitoring path. ${clonedSysAdminProfiles.length} profile${clonedSysAdminProfiles.length !== 1 ? 's' : ''} with System Administrator-like names found.`,
      'Audit the permissions of cloned admin profiles. Replace elevated permissions with targeted Permission Sets. Remove unnecessary admin-level access. Use the standard System Administrator profile only for designated system administrators.',
      { records: clonedSysAdminProfiles.slice(0, 20).map((p: any) => ({ name: p.Name, detail: 'Cloned SysAdmin profile — elevated access outside standard admin profile' })) }
    ));
  }

  // No Transaction Security Policies
  if ((data.transactionSecurityPolicies || []).length === 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      'No Transaction Security Policies Configured',
      'Transaction Security Policies enable real-time monitoring and enforcement of org activity (e.g., block exports >2,000 records, notify on concurrent login from different IPs, alert on mass data deletion). Without policies, these events go undetected.',
      'Create Transaction Security Policies in Setup → Security → Transaction Security for at least: (1) Large data exports, (2) Concurrent logins from different IPs, (3) Mass record deletion. Set action to Notify and Block for high-severity events.',
      {}
    ));
  }

  // Profiles with no active users — dead config
  const profilesWithNoUsers = data.profilesWithNoUsers || [];
  // Exclude well-known system profiles that never have direct users
  const systemProfileNames = new Set(['Guest User', 'Standard Guest', 'Analytics Cloud Integration User', 'Analytics Cloud Security User', 'Authenticated Website', 'Customer Community User', 'Customer Community Login User', 'Partner Community User', 'Partner Community Login User', 'Chatter Free User', 'Chatter External User', 'High Volume Customer Portal User', 'High Volume Customer Portal']);
  const genuineOrphanProfiles = profilesWithNoUsers.filter((p: any) => !systemProfileNames.has(p.Name) && p.UserType === 'Standard');
  if (genuineOrphanProfiles.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      `${genuineOrphanProfiles.length} Standard Profile${genuineOrphanProfiles.length !== 1 ? 's' : ''} With No Active Users Assigned`,
      `${genuineOrphanProfiles.length} standard profile${genuineOrphanProfiles.length !== 1 ? 's' : ''} have no active users. These are dead configuration that adds noise to permission audits and could be inadvertently assigned to new users. The Salesforce Optimizer flagged this pattern.`,
      'Delete or archive profiles not assigned to any active user. Confirm the profile is not used in automation or Experience Cloud guest access before deleting.',
      { records: genuineOrphanProfiles.slice(0, 50).map((p: any) => ({ name: p.Name, detail: 'No active users assigned' })) }
    ));
  }

  // Permission Sets assigned to no users — dead config
  const permSetsWithNoAssignees = data.permSetsWithNoAssignees || [];
  if (permSetsWithNoAssignees.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      `${permSetsWithNoAssignees.length} Custom Permission Set${permSetsWithNoAssignees.length !== 1 ? 's' : ''} Not Assigned to Any User`,
      `${permSetsWithNoAssignees.length} custom permission set${permSetsWithNoAssignees.length !== 1 ? 's' : ''} exist but are not assigned to any user. Unassigned permission sets clutter access reviews and may represent abandoned configurations. The Salesforce Optimizer highlighted this as governance debt.`,
      'Review each unassigned permission set. Delete those that are no longer needed. Add a description to those retained for future use explaining their purpose.',
      { records: permSetsWithNoAssignees.slice(0, 50).map((ps: any) => ({ name: ps.Label || ps.Name, detail: 'Custom permission set — no active user assignments' })) }
    ));
  }

  // PSGs with no users assigned (60+ days old)
  const psgsWithNoUsers = data.psgsWithNoUsers || [];
  if (psgsWithNoUsers.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      `${psgsWithNoUsers.length} Permission Set Group${psgsWithNoUsers.length !== 1 ? 's' : ''} Not Assigned to Any User`,
      `${psgsWithNoUsers.length} custom Permission Set Group${psgsWithNoUsers.length !== 1 ? 's' : ''} over 60 days old have no active user assignments. Unassigned PSGs add noise to access reviews and may represent abandoned role definitions.`,
      'Review each unassigned Permission Set Group. Delete those no longer needed. Document retained PSGs with a description explaining their intended role.',
      { records: psgsWithNoUsers.slice(0, 50).map((psg: any) => ({ name: psg.MasterLabel || psg.DeveloperName, detail: `Created: ${new Date(psg.CreatedDate).toLocaleDateString()} — no users assigned` })) }
    ));
  }

  // Permission sets modified by inactive/departed users
  const permSetsModifiedByInactive = data.permSetsModifiedByInactive || [];
  if (permSetsModifiedByInactive.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'medium',
      `${permSetsModifiedByInactive.length} Custom Permission Set${permSetsModifiedByInactive.length !== 1 ? 's' : ''} Last Modified by an Inactive User`,
      'Permission sets last modified by users who are no longer active represent unreviewed access configurations. If the user left under adverse circumstances or their permissions were revoked for policy reasons, the PSs they configured should be audited for inappropriate grants.',
      'Review each permission set flagged. Verify the permissions granted are still appropriate and align with current business requirements. Assign an active owner to each permission set.',
      { records: permSetsModifiedByInactive.slice(0, 50).map((ps: any) => ({ name: ps.Label || ps.Name, detail: `Last modified by: ${ps.LastModifiedBy?.Name || 'Unknown'} (inactive)` })) }
    ));
  }

  // Total custom PS count governance
  const totalCustomPSCount = data.totalCustomPSCount || 0;
  const totalActiveUserCount = data.totalActiveUserCount || 1;
  if (totalCustomPSCount >= 100) {
    const psPerUser = (totalCustomPSCount / totalActiveUserCount).toFixed(1);
    const psSeverity = totalCustomPSCount >= 200 ? 'high' : 'medium';
    items.push(createDebtItem(
      'sharingSecurity', psSeverity,
      `${totalCustomPSCount} Custom Permission Sets — Governance Review Recommended`,
      `The org has ${totalCustomPSCount} custom permission sets (${psPerUser} per active user). Large PS inventories make access reviews error-prone, slow permission set assignment evaluation at login, and increase the surface area for privilege creep. This count excludes managed package permission sets.`,
      'Audit permission sets for overlap and consolidation opportunities. Use Permission Set Groups to group related PSs by role. Establish a governance process with named owners and quarterly access reviews.',
      { count: totalCustomPSCount, perUser: psPerUser }
    ));
  }

  // Total PSG count governance
  const totalPSGCount = data.totalPSGCount || 0;
  if (totalPSGCount >= 50) {
    const psgSeverity = totalPSGCount >= 100 ? 'high' : 'medium';
    items.push(createDebtItem(
      'sharingSecurity', psgSeverity,
      `${totalPSGCount} Custom Permission Set Groups — Governance Review Recommended`,
      `${totalPSGCount} custom Permission Set Groups exist in this org. While PSGs improve access management over individual PS assignment, a high PSG count without a clear role taxonomy becomes equally difficult to govern and audit.`,
      'Map each PSG to a named business role. Delete PSGs that duplicate functionality. Establish a naming convention and ownership model to keep the PSG inventory manageable.',
      { count: totalPSGCount }
    ));
  }

  // PSGs containing only one permission set (60+ days old, not muting PSGs)
  const psgsWithSingleMember = data.psgsWithSingleMember || [];
  if (psgsWithSingleMember.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      `${psgsWithSingleMember.length} Permission Set Group${psgsWithSingleMember.length !== 1 ? 's' : ''} Contain Only One Permission Set`,
      'Permission Set Groups with a single member provide no grouping benefit over assigning the permission set directly. They add an unnecessary layer of indirection to access management and suggest PSGs were created without a clear grouping strategy.',
      'Either add more permission sets to these PSGs to form meaningful role-based groupings, or dissolve them and assign the contained permission set directly. Retain single-member PSGs only if they use muting permission sets intentionally.',
      { records: psgsWithSingleMember.slice(0, 50).map((psg: any) => ({ name: psg.MasterLabel || psg.DeveloperName, detail: 'Contains only 1 permission set — no grouping benefit' })) }
    ));
  }

  // Roles with no active users
  const rolesWithNoUsers = data.rolesWithNoUsers || [];
  if (rolesWithNoUsers.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'low',
      `${rolesWithNoUsers.length} Role${rolesWithNoUsers.length !== 1 ? 's' : ''} in Hierarchy With No Active Users`,
      `${rolesWithNoUsers.length} role${rolesWithNoUsers.length !== 1 ? 's' : ''} exist in the role hierarchy but have no active users. Empty roles bloat the hierarchy, slow sharing recalculation, and make the org structure harder to read. The Salesforce Optimizer flagged empty roles.`,
      'Delete roles that have no active users and no children in the hierarchy. Flatten the hierarchy where possible — fewer levels means faster sharing recalculation.',
      { records: rolesWithNoUsers.slice(0, 50).map((r: any) => ({ name: r.Name, detail: 'Role with no active users' })) }
    ));
  }

  // Role hierarchy depth — Salesforce recommends 7 levels max
  const allRoles = data.allRoles || [];
  if (allRoles.length > 0) {
    const parentMap = new Map(allRoles.map((r: any) => [r.Id, r.ParentRoleId]));
    let maxDepth = 0;
    for (const role of allRoles) {
      let depth = 0;
      let current = role.Id;
      while (parentMap.get(current)) {
        current = parentMap.get(current);
        depth++;
        if (depth > 50) break; // guard against circular refs
      }
      if (depth > maxDepth) maxDepth = depth;
    }
    if (maxDepth > 10) {
      items.push(createDebtItem(
        'sharingSecurity', 'high',
        `Role Hierarchy is ${maxDepth} Levels Deep — Exceeds Recommended Maximum`,
        `Salesforce recommends a maximum of 7 levels. At ${maxDepth} levels, sharing recalculation when users are added or roles change causes significant performance impact on the org.`,
        'Flatten the role hierarchy where possible. Consolidate intermediate roles that exist only for structural reasons. Target a maximum of 7 levels.',
        { depth: maxDepth }
      ));
    } else if (maxDepth > 7) {
      items.push(createDebtItem(
        'sharingSecurity', 'medium',
        `Role Hierarchy is ${maxDepth} Levels Deep — Approaching Recommended Maximum`,
        `Salesforce recommends keeping the role hierarchy to 7 or fewer levels. At ${maxDepth} levels, the hierarchy is approaching the threshold where sharing recalculation starts to impact performance.`,
        'Review intermediate roles that exist only for structural reasons. Consolidate where possible to flatten the hierarchy toward 7 or fewer levels.',
        { depth: maxDepth }
      ));
    }

    // Role count check
    const totalRoleCount = (data as any).totalRoleCount || 0;
    if (totalRoleCount >= 1000) {
      items.push(createDebtItem(
        'sharingSecurity', 'high',
        `${totalRoleCount} Total Roles — Large Role Hierarchy`,
        `Orgs with 1,000+ roles experience significantly slower sharing recalculation, slower user record saves, and increased risk of async sharing timeouts. Salesforce recommends keeping total role counts well below 500 for most orgs.`,
        'Audit the role hierarchy. Remove roles with no active users. Flatten intermediate roles that add no business value. Consider whether all role-based sharing can be replaced with criteria-based sharing rules or permission sets.',
        { count: totalRoleCount }
      ));
    } else if (totalRoleCount >= 500) {
      items.push(createDebtItem(
        'sharingSecurity', 'medium',
        `${totalRoleCount} Total Roles — Monitor Role Hierarchy Size`,
        `Orgs with 500+ roles start to see performance impacts on sharing recalculation and user saves. Salesforce recommends a lean role hierarchy.`,
        'Audit the role hierarchy. Remove roles with no active users. Flatten intermediate roles that add no business value. Consider whether all role-based sharing can be replaced with criteria-based sharing rules or permission sets.',
        { count: totalRoleCount }
      ));
    }

    // Top-level roles with too many users
    const topLevelRoleUsers: any[] = (data as any).topLevelRoleUsers || [];
    const topLevelWithManyUsers = topLevelRoleUsers.filter((r: any) => (r.userCount || r.expr0 || 0) > 5);
    if (topLevelWithManyUsers.length > 0) {
      items.push(createDebtItem(
        'sharingSecurity', 'medium',
        `${topLevelWithManyUsers.length} Top-Level Role${topLevelWithManyUsers.length !== 1 ? 's' : ''} Have More Than 5 Users`,
        `Users in top-level roles (roles with no parent) can see all records in the org that are below them in the hierarchy. Top-level roles should contain only executive or admin users — widespread use inflates record visibility and undermines least-privilege access.`,
        'Review which users are assigned to top-level roles. Move non-executive users to appropriate roles lower in the hierarchy. If broad visibility is required, use sharing rules or permission sets scoped to specific objects.',
        { records: topLevelWithManyUsers.map((r: any) => ({ name: r.UserRoleId, detail: `${r.userCount || r.expr0} active users in top-level role` })) }
      ));
    }

    // Hierarchy breadth — flag any single level with >50 roles
    const parentMap2 = new Map(allRoles.map((r: any) => [r.Id, r.ParentRoleId]));
    const depthByRole = new Map<string, number>();
    for (const role of allRoles) {
      let depth = 0;
      let current = role.Id;
      const visited = new Set<string>();
      while (parentMap2.get(current) && !visited.has(current)) {
        visited.add(current);
        current = parentMap2.get(current);
        depth++;
      }
      depthByRole.set(role.Id, depth);
    }
    const countByLevel = new Map<number, number>();
    Array.from(depthByRole.values()).forEach((depth) => {
      countByLevel.set(depth, (countByLevel.get(depth) || 0) + 1);
    });
    let maxBreadth = 0;
    let maxBreadthLevel = 0;
    Array.from(countByLevel.entries()).forEach(([level, count]) => {
      if (count > maxBreadth) { maxBreadth = count; maxBreadthLevel = level; }
    });
    if (maxBreadth > 100) {
      items.push(createDebtItem(
        'sharingSecurity', 'high',
        `Role Hierarchy Level ${maxBreadthLevel} Has ${maxBreadth} Roles — Excessively Wide`,
        `A single level of the role hierarchy containing 100+ roles creates governance complexity and slows sharing recalculation. Each role at this level creates a separate branch that Salesforce must traverse during every sharing recalculation event.`,
        'Consolidate roles at this level. Introduce intermediate grouping roles to reduce breadth. Review whether roles at this level represent real business distinctions or were created arbitrarily.',
        { count: maxBreadth, level: maxBreadthLevel }
      ));
    } else if (maxBreadth > 50) {
      items.push(createDebtItem(
        'sharingSecurity', 'medium',
        `Role Hierarchy Level ${maxBreadthLevel} Has ${maxBreadth} Roles — Wide Hierarchy`,
        `A single level of the role hierarchy containing 50+ roles creates governance complexity and slows sharing recalculation. Each role at this level creates a separate branch that Salesforce must traverse during every sharing recalculation event.`,
        'Consolidate roles at this level. Introduce intermediate grouping roles to reduce breadth. Review whether roles at this level represent real business distinctions or were created arbitrarily.',
        { count: maxBreadth, level: maxBreadthLevel }
      ));
    }
  }

  // Active standard users with no role — breaks criteria-based sharing rules
  const usersWithNoRole = (data as any).usersWithNoRole || [];
  if (usersWithNoRole.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'medium',
      `${usersWithNoRole.length} Active User${usersWithNoRole.length !== 1 ? 's' : ''} With No Role Assigned`,
      `${usersWithNoRole.length} active standard user${usersWithNoRole.length !== 1 ? 's' : ''} have no role in the hierarchy. Users without roles are excluded from criteria-based sharing rules that target roles or subordinates, causing them to miss records they should see. This is a common misconfiguration after onboarding.`,
      'Assign a role to every active standard user. If a flat hierarchy is intentional, use permission sets and sharing rules targeting public groups instead of role-based rules.',
      { records: usersWithNoRole.slice(0, 50).map((u: any) => ({ name: u.Name, detail: `${u.Username} — ${u.Profile?.Name || 'Unknown Profile'} — no role assigned` })) }
    ));
  }

  // Profiles with View All Data (non-SysAdmin)
  const profilesWithVAD = (data as any).profilesWithViewAllData || [];
  if (profilesWithVAD.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'critical',
      `${profilesWithVAD.length} Profile${profilesWithVAD.length !== 1 ? 's' : ''} With "View All Data" Permission`,
      `${profilesWithVAD.length} non-System Administrator profile${profilesWithVAD.length !== 1 ? 's have' : ' has'} the "View All Data" permission enabled. This overrides all OWD, sharing rules, and record-level security — users on these profiles can see every record in the org. This is frequently granted temporarily and never revoked.`,
      'Remove "View All Data" from non-admin profiles. Grant object-level visibility via permission sets with View All on specific objects only if required. Audit which users are on these profiles.',
      { records: profilesWithVAD.map((p: any) => ({ name: p.Name, detail: 'Profile has View All Data — bypasses all record-level security' })) }
    ));
  }

  // Profiles with Modify All Data (non-SysAdmin)
  const profilesWithMAD = (data as any).profilesWithModifyAllData || [];
  if (profilesWithMAD.length > 0) {
    items.push(createDebtItem(
      'sharingSecurity', 'critical',
      `${profilesWithMAD.length} Profile${profilesWithMAD.length !== 1 ? 's' : ''} With "Modify All Data" Permission`,
      `${profilesWithMAD.length} non-System Administrator profile${profilesWithMAD.length !== 1 ? 's have' : ' has'} the "Modify All Data" permission enabled. This grants unrestricted read and write access to every record in the org, regardless of OWD or sharing rules. Often granted for data migrations and left in place.`,
      'Remove "Modify All Data" from non-admin profiles immediately. Grant Modify All on specific objects via permission sets only where required by a documented business need.',
      { records: profilesWithMAD.map((p: any) => ({ name: p.Name, detail: 'Profile has Modify All Data — unrestricted read/write on every record' })) }
    ));
  }

  // Permission sets with View All + Modify All on the same object (bypasses OWD per-object)
  const objVADMAD = (data as any).permSetsWithObjectVADMAD || [];
  if (objVADMAD.length > 0) {
    const psNameSet = new Set(objVADMAD.map((r: any) => r.Parent?.Name).filter(Boolean));
    const psNames = Array.from(psNameSet);
    items.push(createDebtItem(
      'sharingSecurity', 'high',
      `${psNames.length} Permission Set${psNames.length !== 1 ? 's' : ''} With Both View All and Modify All on an Object`,
      `${psNames.length} custom permission set${psNames.length !== 1 ? 's grant' : ' grants'} both View All Records and Modify All Records on the same object. This effectively bypasses OWD and sharing rules for that object for any user assigned the permission set.`,
      'Review each permission set and remove View All / Modify All where not strictly required. Use sharing rules and manual sharing instead to grant targeted access.',
      { records: objVADMAD.slice(0, 50).map((r: any) => ({ name: r.Parent?.Name || 'Unknown PS', detail: `${r.SobjectType} — View All + Modify All` })) }
    ));
  }

  // Public groups with "All Internal Users" or "All Partner Users" as members
  const publicGroupsWithAllUsers = (data as any).publicGroupsWithAllUsers || [];
  if (publicGroupsWithAllUsers.length > 0) {
    items.push(createDebtItem('sharingSecurity', 'high',
      `${publicGroupsWithAllUsers.length} Public Group${publicGroupsWithAllUsers.length !== 1 ? 's' : ''} Include "All Internal Users" or "All Partner Users"`,
      `${publicGroupsWithAllUsers.length} public group${publicGroupsWithAllUsers.length !== 1 ? 's include' : ' includes'} the "All Internal Users" or "All Partner Users" system groups as members. Any sharing rules that grant access to these groups give that access to every user in the org, effectively making the record visible org-wide. This is a common misconfiguration that circumvents OWD settings.`,
      'Audit sharing rules associated with these groups. Replace broad group membership with role-based or criteria-based sharing rules that target specific user populations. Remove All Internal Users from public groups used in sharing rules unless org-wide sharing is intentionally required.',
      { records: publicGroupsWithAllUsers.slice(0, 30).map((g: any) => ({ name: g.Group?.Name || 'Unknown Group', detail: 'Contains All Internal Users — org-wide sharing risk' })) }
    ));
  }

  // Users whose password has not changed in over 365 days
  const usersPasswordStale = (data as any).usersPasswordStale || [];
  if (usersPasswordStale.length > 0) {
    items.push(createDebtItem('sharingSecurity', 'medium',
      `${usersPasswordStale.length} Active User${usersPasswordStale.length !== 1 ? 's' : ''} Have Not Changed Password in Over 365 Days`,
      `${usersPasswordStale.length} active, non-SSO user${usersPasswordStale.length !== 1 ? 's have' : ' has'} not changed their password in more than a year. Stale passwords increase the blast radius of credential theft from phishing or data breaches. Industry standards (NIST 800-63B) recommend forced rotation when compromise is suspected.`,
      'Enable password expiration in the org-wide password policy (Setup → Password Policies). Require affected users to reset their passwords immediately. Evaluate enabling MFA or SSO enforcement to reduce reliance on passwords altogether.',
      { records: usersPasswordStale.slice(0, 50).map((u: any) => ({ name: u.Username || u.Name, detail: `Last password change: ${u.LastPasswordChangeDate ? new Date(u.LastPasswordChangeDate).toLocaleDateString() : 'never'}` })) }
    ));
  }

  // Custom profiles with no IP restrictions configured
  const profiles = data.profiles || [];
  const loginIpRanges = data.loginIpRanges || [];
  const profilesWithIpRestrictions = new Set(loginIpRanges.map((r: any) => r.ProfileId));
  const customProfilesNoIpRange = profiles.filter((p: any) =>
    !p.Name?.startsWith('Standard') &&
    !p.Name?.includes('Chatter') &&
    !p.Name?.includes('Guest') &&
    !p.Name?.includes('Customer Community') &&
    !p.Name?.includes('Partner Community') &&
    !profilesWithIpRestrictions.has(p.Id)
  );
  if (customProfilesNoIpRange.length > 0) {
    items.push(createDebtItem('sharingSecurity', 'medium',
      `${customProfilesNoIpRange.length} Custom Profile${customProfilesNoIpRange.length !== 1 ? 's' : ''} Have No Login IP Restrictions`,
      `${customProfilesNoIpRange.length} custom profile${customProfilesNoIpRange.length !== 1 ? 's have' : ' has'} no login IP range restrictions configured. Without IP restrictions, users on these profiles can authenticate from any network — including untrusted or compromised networks. IP restrictions are a key defense-in-depth control that limits the window for credential-based attacks.`,
      'Add login IP ranges to all internal-user profiles restricting access to your corporate network ranges and trusted VPN IPs. For remote-first orgs, pair IP restrictions with MFA enforcement as a compensating control.',
      { records: customProfilesNoIpRange.slice(0, 30).map((p: any) => ({ name: p.Name, detail: 'No login IP ranges configured' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Sharing & Security',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessIntegrations(data: IntegrationData): CategoryScore {
  const items: DebtItem[] = [];

  // Remote site settings with protocol security disabled
  const insecureRemoteSites = data.remoteSiteSettings.filter(
    (rs: any) => rs.DisableProtocolSecurity === true
  );
  if (insecureRemoteSites.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'critical',
      `${insecureRemoteSites.length} Remote Sites with Protocol Security Disabled`,
      'Disabling protocol security allows connections to sites with invalid SSL certificates.',
      'Re-enable protocol security. Fix certificate issues on target systems instead of bypassing validation.',
      { records: insecureRemoteSites.map((rs:any) => ({ name: rs.EndpointUrl })) }
    ));
  }

  // Inactive remote site settings (dead config)
  const inactiveRemoteSites = data.remoteSiteSettings.filter(
    (rs: any) => rs.IsActive === false
  );
  if (inactiveRemoteSites.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'low',
      `${inactiveRemoteSites.length} Inactive Remote Site Settings`,
      'Inactive remote site settings add clutter and may indicate abandoned integrations.',
      'Delete remote site settings for integrations that are no longer in use.',
      { records: inactiveRemoteSites.map((rs:any) => ({ name: rs.EndpointUrl })) }
    ));
  }

  // Connected apps without descriptions
  const undocumentedApps = data.connectedApps.filter(
    (app: any) => !app.Description || app.Description.trim() === ''
  );
  if (undocumentedApps.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'low',
      `${undocumentedApps.length} Connected Apps Without Descriptions`,
      'Undocumented connected apps make it impossible to audit which systems have access to the org.',
      'Document each connected app with its purpose, owning team, and data it accesses.',
      { records: undocumentedApps.map((a:any) => ({ name: a.Name })) }
    ));
  }

  // Apex classes with hardcoded endpoint URLs (not using Named Credentials)
  const hardcodedEndpoints = data.apexCallouts.filter((c: any) => {
    const body = c.Body || '';
    return /new\s+HttpRequest\(\)/.test(body) && /setEndpoint\s*\(\s*['"](?!callout:)[^{]/.test(body);
  });
  if (hardcodedEndpoints.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'high',
      `${hardcodedEndpoints.length} Classes with Hardcoded HTTP Endpoints`,
      'Hardcoded endpoints bypass Named Credentials, exposing URLs/credentials and breaking across sandboxes.',
      'Migrate callouts to use Named Credentials so credentials are managed centrally and securely.',
      { records: hardcodedEndpoints.map((c:any) => ({ name: c.Name })) }
    ));
  }

  // Named credentials using Password auth — legacy pattern
  const passwordAuthCreds = data.namedCredentials.filter(
    (nc: any) => nc.AuthenticationProtocol === 'Password'
  );
  if (passwordAuthCreds.length > 0) {
    items.push(createDebtItem(
      'integrations', 'high',
      `${passwordAuthCreds.length} Named Credential${passwordAuthCreds.length !== 1 ? 's' : ''} Using Password Authentication`,
      `${passwordAuthCreds.length} Named Credential${passwordAuthCreds.length !== 1 ? 's use' : ' uses'} Username-Password authentication. Password-based credentials are a legacy pattern — credentials can expire or be changed without notice, breaking integrations silently. OAuth 2.0 (Client Credentials or JWT) is the current Salesforce standard.`,
      'Migrate Named Credentials using Password auth to OAuth 2.0 where the target system supports it. Use External Credentials with OAuth Client Credentials flow for modern system-to-system integrations.',
      { records: passwordAuthCreds.map((nc: any) => ({ name: nc.DeveloperName, detail: `Password auth — ${nc.Endpoint || 'endpoint not set'}` })) }
    ));
  }

  // Named credentials using per-user principal (harder to manage)
  const perUserCreds = data.namedCredentials.filter(
    (nc: any) => nc.PrincipalType === 'PerUser'
  );
  if (perUserCreds.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'medium',
      `${perUserCreds.length} Named Credentials Using Per-User Auth`,
      'Per-user named credentials require every user to authenticate, which breaks automated processes.',
      'Use Named Principal credentials for system integrations. Reserve Per-User only for user-delegated flows.',
      { records: perUserCreds.map((nc:any) => ({ name: nc.DeveloperName })) }
    ));
  }

  // API versions ≤30 — retired Summer '25, completely broken
  const retiredApiClasses = (data.retiredApiApexClasses || []);
  if (retiredApiClasses.length > 0) {
    items.push(createDebtItem(
      'integrations',
      'critical',
      `${retiredApiClasses.length} Apex Class${retiredApiClasses.length !== 1 ? 'es' : ''} on Retired API Versions (≤v30)`,
      `API versions 21.0–30.0 were retired in Summer '25. ${retiredApiClasses.length} Apex class${retiredApiClasses.length !== 1 ? 'es' : ''} are still on API versions ≤30 and are non-functional in production.`,
      'Immediately update all Apex classes on API versions ≤30 to a supported version (minimum v31, recommended v62+). These classes are broken in production.',
      { records: retiredApiClasses.slice(0, 50).map((c: any) => ({ name: c.Name, detail: `API v${c.ApiVersion} — retired Summer '25, broken in production` })) }
    ));
  }

  // Active PushTopics — deprecated Summer '26
  const integrationPushTopics = data.activePushTopics || [];
  if (integrationPushTopics.length > 0) {
    items.push(createDebtItem(
      'integrations', 'high',
      `${integrationPushTopics.length} Active PushTopic${integrationPushTopics.length !== 1 ? 's' : ''} — Streaming API Deprecated Summer '26`,
      `PushTopics (Streaming API) are deprecated in Summer '26. ${integrationPushTopics.length} active PushTopic${integrationPushTopics.length !== 1 ? 's' : ''} will stop working after enforcement. External systems subscribing to PushTopics will lose real-time data without migration.`,
      'Migrate PushTopic consumers to Platform Events (high-volume event bus) or Change Data Capture (CDC) for object change notifications. Both APIs are GA and receive ongoing investment.',
      { records: integrationPushTopics.slice(0, 30).map((pt: any) => ({ name: pt.Name, detail: `API v${pt.ApiVersion} — deprecated Summer '26` })) }
    ));
  }

  // No External Credentials — using legacy Named Credentials only
  if ((data as any).externalCredentialQueryWorked !== false && (data.externalCredentialCount || 0) === 0 && data.namedCredentials.length > 0) {
    items.push(createDebtItem(
      'integrations', 'medium',
      'No External Credentials Configured — Using Legacy Named Credentials Only',
      'External Credentials (introduced Winter \'23) are the modern replacement for Named Credentials. They support OAuth 2.0 Client Credentials flow, per-user auth, and External Client Apps. Zero External Credentials with Named Credentials in use indicates auth management has not been modernised.',
      'Create External Credentials in Setup → Security → Named Credentials → External Credentials for each integration. Migrate Named Credentials to reference External Credentials for proper OAuth flows.',
      { count: data.namedCredentials.length }
    ));
  }

  // No dedicated integration user
  if ((data.dedicatedIntegrationUserCount || 0) === 0 && data.connectedApps.length > 5) {
    items.push(createDebtItem(
      'integrations', 'medium',
      'No Dedicated Integration User Profiles Found — Connected Apps May Use Named Users',
      'Connected Apps exist but no dedicated integration user profiles (API Only, Integration, Service Account) were found. Integrations running as named human users cause audit trail pollution, break when the user leaves, and grant more permissions than required.',
      'Create dedicated service account users with API-only profiles for each integration. Assign minimum required permissions via Permission Sets. Disable UI login for integration user profiles.',
      { count: data.connectedApps.length }
    ));
  }

  // Remote Site Settings with wildcard or overly broad URLs
  const wildcardRemoteSites = (data as any).wildcardRemoteSites || [];
  if (wildcardRemoteSites.length > 0) {
    items.push(createDebtItem('integrations', 'high',
      `${wildcardRemoteSites.length} Remote Site Setting${wildcardRemoteSites.length !== 1 ? 's' : ''} Use Wildcard or Root Domain URLs`,
      `${wildcardRemoteSites.length} Remote Site Setting${wildcardRemoteSites.length !== 1 ? 's' : ''} allow callouts to an entire domain (e.g., https://example.com) rather than a specific endpoint (e.g., https://api.example.com/v2/). Overly broad Remote Site Settings allow Apex callouts to any path on that domain, widening the blast radius if the callout logic is ever manipulated or a subdomain is compromised.`,
      'Replace root-domain Remote Site Settings with the most specific URL path required. Use Named Credentials instead of Remote Site Settings for authenticated callouts — Named Credentials enforce endpoint specificity by design and manage auth separately from callout URLs.',
      { records: wildcardRemoteSites.slice(0, 20).map((r: any) => ({ name: r.EndpointUrl || r.Name, detail: 'Root/wildcard endpoint — overly permissive callout scope' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Integrations',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessTestCoverage(data: TestCoverageData): CategoryScore {
  const items: DebtItem[] = [];

  const totalExecutable = data.apexClasses.length + data.apexTriggers.length;

  // Ratio of test classes to production classes
  if (totalExecutable > 0) {
    const testRatio = data.testClasses.length / totalExecutable;
    if (testRatio < 0.3) {
      items.push(createDebtItem(
        'testCoverage',
        'high',
        `Low Test Class Ratio (${data.testClasses.length} tests for ${totalExecutable} classes/triggers)`,
        'Too few test classes relative to production code. Complex business logic may be untested.',
        'Aim for at least one test class per trigger and one per service/handler class.',
        { testClasses: data.testClasses.length, productionComponents: totalExecutable }
      ));
    }
  }

  // Scope coverage to org-owned components only (ApexCodeCoverageAggregate returns managed pkg records too)
  const orgComponentIds = new Set([
    ...data.apexClasses.map((c: any) => c.Id),
    ...data.apexTriggers.map((t: any) => t.Id),
  ]);
  const orgCoverage = data.coverage.filter((c: any) => orgComponentIds.has(c.ApexClassOrTriggerId));

  // Classes/triggers with 0% coverage (not tested at all)
  const coveredIds = new Set(orgCoverage.map((c: any) => c.ApexClassOrTriggerId));
  const untestedClasses = data.apexClasses.filter((c: any) => !coveredIds.has(c.Id) && (c.LengthWithoutComments || 0) > 0);
  const untestedTriggers = data.apexTriggers.filter((t: any) => !coveredIds.has(t.Id));
  const totalUntested = untestedClasses.length + untestedTriggers.length;
  if (totalUntested > 0) {
    items.push(createDebtItem(
      'testCoverage',
      'critical',
      `${totalUntested} Classes/Triggers with No Test Coverage`,
      `${untestedClasses.length} classes and ${untestedTriggers.length} triggers have zero coverage. These will block deployments.`,
      'Write at minimum a test class that exercises the primary happy path for each untested component.',
      { records: [...untestedClasses.map((c:any) => ({ name: c.Name, detail: 'Class · 0%' })), ...untestedTriggers.map((t:any) => ({ name: t.Name, detail: 'Trigger · 0%' }))] }
    ));
  }

  // Classes below 75% — scoped to org-owned components
  const lowCoverage = orgCoverage.filter((c: any) => {
    const total = (c.NumLinesCovered || 0) + (c.NumLinesUncovered || 0);
    if (total === 0) return false;
    return (c.NumLinesCovered / total) < 0.75;
  });
  if (lowCoverage.length > 0) {
    const below50 = lowCoverage.filter((c: any) => {
      const total = c.NumLinesCovered + c.NumLinesUncovered;
      return (c.NumLinesCovered / total) < 0.5;
    });
    items.push(createDebtItem(
      'testCoverage',
      below50.length > 3 ? 'critical' : 'high',
      `${lowCoverage.length} Classes/Triggers Below 75% Test Coverage`,
      `${below50.length} components are below 50%. These are high-risk for deployment failures and regressions.`,
      'Prioritize test coverage for triggers, batch classes, and service classes first.',
      { records: lowCoverage.map((c: any) => {
        const total = c.NumLinesCovered + c.NumLinesUncovered;
        const pct = Math.round((c.NumLinesCovered / total) * 100);
        return { name: (c.ApexClassOrTrigger && c.ApexClassOrTrigger.Name) || c.ApexClassOrTriggerId || 'Unknown', detail: `${pct}% coverage` };
      }) }
    ));
  }

  // Triggers without a corresponding test class (by name convention)
  const triggerNames = data.apexTriggers.map((t: any) => t.Name.toLowerCase());
  const testClassNames = data.testClasses.map((t: any) => t.Name.toLowerCase());
  const triggersWithoutTest = triggerNames.filter(name =>
    !testClassNames.some(tc => tc.includes(name) || tc.includes(name.replace('trigger', '')))
  );
  if (triggersWithoutTest.length > 0) {
    items.push(createDebtItem(
      'testCoverage',
      'medium',
      `${triggersWithoutTest.length} Triggers Without a Dedicated Test Class`,
      'Triggers lacking a dedicated test class are often tested indirectly and incompletely.',
      'Create a dedicated test class per trigger that covers all trigger contexts (insert, update, delete, bulk).',
      { records: triggersWithoutTest.map((name:string) => ({ name })) }
    ));
  }

  // TC-5: ApexAssertionsShouldIncludeMessage (PMD)
  const assertsNoMessage = data.testClasses.filter((c: any) => {
    const body = c.Body || '';
    return (/System\.(assertEquals|assertNotEquals)\s*\(\s*(?:[^,()]+|\([^()]*\))+\s*,\s*(?:[^,()]+|\([^()]*\))+\s*\)/gi.test(body) ||
            /System\.assert\s*\(\s*(?:[^,()]+|\([^()]*\))+\s*\)/gi.test(body)) &&
           !/System\.(assertEquals|assertNotEquals)\s*\(\s*(?:[^,()]+|\([^()]*\))+\s*,\s*(?:[^,()]+|\([^()]*\))+\s*,\s*['"`]/gi.test(body) &&
           !/System\.assert\s*\(\s*(?:[^,()]+|\([^()]*\))+\s*,/gi.test(body);
  });
  if (assertsNoMessage.length > 0) {
    items.push(createDebtItem(
      'testCoverage', 'low',
      `${assertsNoMessage.length} Test Class${assertsNoMessage.length !== 1 ? 'es' : ''} Have Assert Statements Without a Message`,
      'Assert statements without a message parameter make test failures cryptic — the only output is "Assertion failed" with no context. This is flagged by PMD (ApexAssertionsShouldIncludeMessage).',
      'Add a descriptive message to each assert: System.assertEquals(expected, actual, \'Description of what was expected\').',
      { records: assertsNoMessage.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'Assert statements missing message parameter' })) }
    ));
  }

  // TC-6: ApexUnitTestClassShouldHaveRunAs (PMD)
  const noRunAs = data.testClasses.filter((c: any) => {
    const body = c.Body || '';
    if (!body) return false;
    return !(/System\.runAs\s*\(/gi.test(body));
  });
  if (noRunAs.length > 0) {
    items.push(createDebtItem(
      'testCoverage', 'medium',
      `${noRunAs.length} Test Class${noRunAs.length !== 1 ? 'es' : ''} Do Not Use System.runAs()`,
      'Test classes that never use System.runAs() only test code under the System Administrator context. Multi-user scenarios, sharing rules, and permission-based behavior are untested. This is flagged by PMD (ApexUnitTestClassShouldHaveRunAs).',
      'Add at least one test method per class that uses System.runAs(testUser) with a user that has restricted permissions. This validates that sharing rules and FLS are enforced correctly.',
      { records: noRunAs.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'No System.runAs() — multi-user scenarios untested' })) }
    ));
  }

  // TC-7: ApexUnitTestMethodShouldHaveIsTestAnnotation (PMD)
  const testMethodKeyword = data.testClasses.filter((c: any) => {
    const body = c.Body || '';
    return /\btestMethod\b/gi.test(body);
  });
  if (testMethodKeyword.length > 0) {
    items.push(createDebtItem(
      'testCoverage', 'low',
      `${testMethodKeyword.length} Test Class${testMethodKeyword.length !== 1 ? 'es' : ''} Use the Deprecated testMethod Keyword`,
      'The testMethod modifier is a legacy keyword deprecated in favor of the @isTest annotation. It is no longer supported in API v28+ test execution contexts and may be removed in a future release. This is flagged by PMD (ApexUnitTestMethodShouldHaveIsTestAnnotation).',
      'Replace all instances of "static testMethod void" with "@isTest static void" in test classes.',
      { records: testMethodKeyword.slice(0, 30).map((c: any) => ({ name: c.Name, detail: 'testMethod keyword — deprecated, replace with @isTest annotation' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Test Coverage',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

// Human-readable label map for Salesforce API limit names
const LIMIT_LABELS: Record<string, string> = {
  ActiveScratchOrgs: 'Active Scratch Orgs',
  AnalyticsExternalDataSizeMB: 'Analytics External Data (MB)',
  CustomObjects: 'Custom Objects',
  ConcurrentAsyncGetReportInstances: 'Concurrent Async Report Instances',
  ConcurrentEinsteinDataInsightsStoryCreation: 'Concurrent Einstein Insights Story Creation',
  ConcurrentEinsteinDiscoveryStoryCreation: 'Concurrent Einstein Discovery Story Creation',
  ConcurrentSyncReportRuns: 'Concurrent Sync Report Runs',
  DailyApiRequests: 'Daily API Requests',
  DailyAsyncApexExecutions: 'Daily Async Apex Executions',
  DailyBulkApiBatches: 'Daily Bulk API Batches',
  DailyBulkV2QueryFileStorageMB: 'Daily Bulk V2 Query File Storage (MB)',
  DailyBulkV2QueryJobs: 'Daily Bulk V2 Query Jobs',
  DailyDeliveredPlatformEvents: 'Daily Delivered Platform Events',
  DailyDurableGenericStreamingApiEvents: 'Daily Durable Generic Streaming Events',
  DailyDurableStreamingApiEvents: 'Daily Durable Streaming Events',
  DailyEinsteinDiscoveryPredictAPICalls: 'Daily Einstein Discovery Predict API Calls',
  DailyEinsteinDiscoveryPredictionsByCDC: 'Daily Einstein Discovery Predictions (CDC)',
  DailyFunctionsApiCallLimit: 'Daily Functions API Calls',
  DailyGenericStreamingApiEvents: 'Daily Generic Streaming Events',
  DailyPublishedPlatformEvents: 'Daily Published Platform Events',
  DailyPublishedStandardVolumePlatformEvents: 'Daily Published Standard Volume Platform Events',
  DailyScratchOrgs: 'Daily Scratch Orgs',
  DailyStreamingApiEvents: 'Daily Streaming API Events',
  DailyWorkflowEmails: 'Daily Workflow Emails',
  DailyScheduledFlowInterviews: 'Daily Scheduled Flow Interviews',
  DailyScheduledPathInterviews: 'Daily Scheduled Path Executions',
  FlexQueueJobs: 'Apex Flex Queue Jobs',
  ConcurrentApexBatches: 'Concurrent Batch Apex Jobs',
  PermissionSetGroups: 'Permission Set Groups',
  DataStorageMB: 'Data Storage (MB)',
  FileStorageMB: 'File Storage (MB)',
  HourlyAsyncReportRuns: 'Hourly Async Report Runs',
  HourlyDashboardRefreshes: 'Hourly Dashboard Refreshes',
  HourlyDashboardResults: 'Hourly Dashboard Results',
  HourlyDashboardStatuses: 'Hourly Dashboard Statuses',
  HourlyLongTermIdMapping: 'Hourly Long-Term ID Mapping',
  HourlyManagedContentPublicRequests: 'Hourly Managed Content Public Requests',
  HourlyODataCallout: 'Hourly OData Callout',
  HourlyPublishedPlatformEvents: 'Hourly Published Platform Events',
  HourlyPublishedStandardVolumePlatformEvents: 'Hourly Published Standard Volume Platform Events',
  HourlyShortTermIdMapping: 'Hourly Short-Term ID Mapping',
  HourlySyncReportRuns: 'Hourly Sync Report Runs',
  HourlyTimeBasedWorkflow: 'Hourly Time-Based Workflow',
  MassEmail: 'Mass Email',
  MaxConcurrentStaticResourceRequests: 'Max Concurrent Static Resource Requests',
  MonthlyEinsteinDiscoveryCommits: 'Monthly Einstein Discovery Commits',
  MonthlyPlatformEventsUsageEntitlement: 'Monthly Platform Events Entitlement',
  Package2VersionCreates: 'Package2 Version Creates',
  Package2VersionCreatesWithoutValidation: 'Package2 Version Creates (No Validation)',
  PermissionSets: 'Permission Sets',
  SingleEmail: 'Single Email',
  StreamingApiConcurrentClients: 'Streaming API Concurrent Clients'
};

export function assessOrgLimits(data: OrgLimitsData): CategoryScore {
  const items: DebtItem[] = [];

  // Storage limits use a lower threshold (25/50/75/90%) — storage grows monotonically
  // and remediation takes time, so earlier warnings are valuable.
  const STORAGE_LIMITS = new Set(['DataStorageMB', 'FileStorageMB']);
  const storageLimits = data.limits.filter(l => STORAGE_LIMITS.has(l.name));
  const nonStorageLimits = data.limits.filter(l => !STORAGE_LIMITS.has(l.name));

  storageLimits.forEach(l => {
    const label = LIMIT_LABELS[l.name] || l.name;
    const severity = l.usedPct >= 90 ? 'critical' : l.usedPct >= 75 ? 'high' : l.usedPct >= 50 ? 'medium' : l.usedPct >= 25 ? 'low' : null;
    if (!severity) return;
    items.push(createDebtItem(
      'orgLimits',
      severity,
      `${label}: ${l.usedPct}% Used (${l.used.toLocaleString()} MB / ${l.max.toLocaleString()} MB)`,
      severity === 'low'
        ? `Storage is at ${l.usedPct}% — early monitoring is recommended. Storage grows monotonically and remediation (archiving, deletion, external storage) takes time to plan and execute.`
        : `Storage is at ${l.usedPct}% used. At 100% Salesforce will stop allowing new records or file uploads depending on the storage type.`,
      `Archive or delete old records and files. Consider routing large file volumes to external storage (SharePoint, Box) via Files Connect. Review and purge legacy Attachments and old ContentDocument records. Contact Salesforce to purchase additional storage if needed.`,
      { name: l.name, used: l.used, max: l.max, remaining: l.remaining, usedPct: l.usedPct }
    ));
  });

  const critical = nonStorageLimits.filter(l => l.usedPct >= 90);
  const high = nonStorageLimits.filter(l => l.usedPct >= 75 && l.usedPct < 90);
  const medium = nonStorageLimits.filter(l => l.usedPct >= 50 && l.usedPct < 75);

  critical.forEach(l => {
    const label = LIMIT_LABELS[l.name] || l.name;
    items.push(createDebtItem(
      'orgLimits',
      'critical',
      `${label}: ${l.usedPct}% Used (${l.used.toLocaleString()} / ${l.max.toLocaleString()})`,
      `This limit is critically close to exhaustion. At 100% the org will begin rejecting operations dependent on this limit.`,
      `Immediately review usage and reduce consumption. Contact Salesforce to purchase additional capacity if needed.`,
      { name: l.name, used: l.used, max: l.max, remaining: l.remaining, usedPct: l.usedPct }
    ));
  });

  high.forEach(l => {
    const label = LIMIT_LABELS[l.name] || l.name;
    items.push(createDebtItem(
      'orgLimits',
      'high',
      `${label}: ${l.usedPct}% Used (${l.used.toLocaleString()} / ${l.max.toLocaleString()})`,
      `This limit is at high utilization and could be exhausted under peak load.`,
      `Monitor this limit closely. Optimize usage patterns and plan for capacity increases before hitting the ceiling.`,
      { name: l.name, used: l.used, max: l.max, remaining: l.remaining, usedPct: l.usedPct }
    ));
  });

  medium.forEach(l => {
    const label = LIMIT_LABELS[l.name] || l.name;
    items.push(createDebtItem(
      'orgLimits',
      'medium',
      `${label}: ${l.usedPct}% Used (${l.used.toLocaleString()} / ${l.max.toLocaleString()})`,
      `This limit is trending toward high utilization. Worth monitoring as usage grows.`,
      `Review usage trends over time. Optimize if growth is steady to avoid future incidents.`,
      { name: l.name, used: l.used, max: l.max, remaining: l.remaining, usedPct: l.usedPct }
    ));
  });

  // ── Apex class count approaching org limit ────────────────────────────────────
  const apexCount = data.apexClassCount || 0;
  if (apexCount > 4000) {
    const apexSeverity = apexCount > 4500 ? 'high' : 'medium';
    const apexTitle = apexCount > 4500
      ? `${apexCount.toLocaleString()} Active Apex Classes — Approaching Org Limit (~5,000)`
      : `${apexCount.toLocaleString()} Active Apex Classes — Monitor Org Limit`;
    const apexDesc = apexCount > 4500
      ? `Salesforce orgs have an effective ceiling of ~5,000 Apex classes. At ${apexCount} classes, the org is critically close to triggering deployment failures.`
      : 'The org is approaching the ~5,000 Apex class threshold. Continued growth without pruning will eventually cause deployment failures.';
    items.push(createDebtItem('orgLimits', apexSeverity, apexTitle, apexDesc,
      'Audit all Apex classes. Delete unused classes, consolidate overly-fragmented utility classes, and evaluate managed packages that contribute to class count.',
      {}
    ));
  }

  // ── Total Apex character count approaching 3M org limit ──────────────────────
  // LengthWithoutComments is character count (Salesforce Tooling API field).
  // The query includes managed package classes because they count toward the same ceiling.
  // The default org limit is 3M characters; Salesforce can raise it via a support case
  // but does not expose the current limit via any API, so we always compare against 3M.
  const APEX_CHAR_LIMIT = 3_000_000;
  const totalApexCharacters = data.totalApexCharacters || 0;
  if (totalApexCharacters > 0) {
    const apexCharPct = Math.round((totalApexCharacters / APEX_CHAR_LIMIT) * 100);
    if (apexCharPct >= 50) {
      const apexCharSeverity = apexCharPct >= 90 ? 'critical' : apexCharPct >= 75 ? 'high' : 'medium';
      const apexCharTitle = `Total Apex Code: ${totalApexCharacters.toLocaleString()} Characters (${apexCharPct}% of 3M Limit)`;
      const apexCharDesc = apexCharPct >= 90
        ? `The org is critically close to Salesforce's 3-million character Apex code limit. At 100% the org will be unable to deploy new Apex code until the limit is raised via a Salesforce support case.`
        : `The org has consumed ${apexCharPct}% of its 3-million character Apex code limit (including managed package code). Continued growth without pruning will eventually require a support case to raise the limit.`;
      items.push(createDebtItem('orgLimits', apexCharSeverity, apexCharTitle, apexCharDesc,
        'Audit Apex classes for dead code, unused utility classes, and over-fragmented helpers. Delete or deprecate unused classes. If the limit is genuinely reached, open a Salesforce support case to request a character limit increase. Note: this count includes managed package code which cannot be reduced without uninstalling packages.',
        { totalChars: totalApexCharacters, limitChars: APEX_CHAR_LIMIT, pct: apexCharPct }
      ));
    }
  }

  // Custom object count — handled by the generic limits loop above using edition-accurate values from the limits API.

  // ── Scheduled Apex count approaching 100-job limit ────────────────────────────
  const scheduledApexJobs: any[] = (data as any).scheduledApexJobs || [];
  const scheduledApexCount = scheduledApexJobs.length;
  if (scheduledApexCount > 0) {
    const scheduledApexPct = scheduledApexCount;
    const scheduledApexRecords = scheduledApexJobs.map((j: any) => ({
      name: (j.CronJobDetail && j.CronJobDetail.Name) || j.Id || 'Unknown',
      detail: j.NextFireTime ? `Next: ${new Date(j.NextFireTime).toLocaleDateString()}` : j.State || ''
    }));
    if (scheduledApexPct >= 50) {
      const schSeverity = scheduledApexPct >= 90 ? 'critical' : scheduledApexPct >= 75 ? 'high' : 'medium';
      const schSuffix = scheduledApexPct >= 90 ? 'Critically Close to 100-Job Limit' : scheduledApexPct >= 75 ? 'Approaching 100-Job Limit' : 'Monitor 100-Job Limit';
      items.push(createDebtItem('orgLimits', schSeverity,
        `${scheduledApexCount} Scheduled Apex Jobs — ${schSuffix}`,
        `Salesforce limits each org to 100 scheduled Apex jobs. At ${scheduledApexCount} jobs (${scheduledApexPct}% of the limit), growth should be monitored to avoid hitting the ceiling.`,
        'Review CronTrigger records in Setup → Scheduled Jobs. Delete or consolidate jobs that can share a single schedulable class.',
        { records: scheduledApexRecords }));
    }
  }

  // ── Custom fields per object approaching per-object limit ─────────────────────
  const CUSTOM_FIELD_LIMIT = 500;
  const customFieldsPerObject: any[] = (data as any).customFieldsPerObject || [];
  customFieldsPerObject.forEach((obj: any) => {
    const fieldCount = obj.fieldCount || obj.expr0 || 0;
    const objName = (obj.EntityDefinition && obj.EntityDefinition.QualifiedApiName) || obj.EntityDefinitionId || 'Unknown Object';
    const pct = Math.round((fieldCount / CUSTOM_FIELD_LIMIT) * 100);
    if (pct >= 50) {
      const cfSeverity = pct >= 90 ? 'critical' : pct >= 75 ? 'high' : 'medium';
      const cfDesc = pct >= 90
        ? `Objects approaching the custom field limit cause deployment failures when new fields are added. At ${pct}% utilization, developers will encounter cryptic errors.`
        : `This object has accumulated a significant number of custom fields. Continued growth risks hitting the per-object limit.`;
      items.push(createDebtItem('orgLimits', cfSeverity,
        `${objName}: ${fieldCount} Custom Fields (${pct}% of ${CUSTOM_FIELD_LIMIT}-Field Limit)`,
        cfDesc,
        'Audit custom fields on this object. Delete unused fields, consolidate related fields, or move fields to a related custom object.',
        { object: objName, count: fieldCount }));
    }
  });

  // ── Platform Cache — no partitions configured ─────────────────────────────────
  const platformCachePartitions: any[] = (data as any).platformCachePartitions || [];
  if (platformCachePartitions.length === 0) {
    items.push(createDebtItem('orgLimits', 'low',
      'No Platform Cache Partitions Configured',
      'Platform Cache lets Apex store frequently accessed data in org-level or session-level cache, reducing SOQL queries and governor limit pressure. With no partitions configured, every request that could benefit from caching hits the database instead.',
      'Create at least one Platform Cache partition in Setup → Platform Cache. Assign org cache allocation for frequently queried reference data (settings, picklist values, feature flags). Implement Cache.Org.put/get in high-frequency Apex code paths.',
      {}));
  }

  // ── Active Flows approaching 2,000-flow limit ─────────────────────────────────
  const activeFlowCount = (data as any).activeFlowCount || 0;
  if (activeFlowCount > 0) {
    const ACTIVE_FLOW_LIMIT = 2000;
    const activeFlowPct = Math.round((activeFlowCount / ACTIVE_FLOW_LIMIT) * 100);
    if (activeFlowPct >= 50) {
      const afSeverity = activeFlowPct >= 90 ? 'critical' : activeFlowPct >= 75 ? 'high' : 'medium';
      items.push(createDebtItem('orgLimits', afSeverity,
        `${activeFlowCount.toLocaleString()} Active Flows — ${activeFlowPct}% of 2,000-Flow Limit`,
        'Salesforce enforces a hard limit of 2,000 active flows per org. Growth should be monitored to avoid hitting the ceiling.',
        'Deactivate or delete flows that are no longer in use. Consolidate duplicate automation into single flows. Review abandoned flow definitions in Flow Builder.',
        { count: activeFlowCount }));
    }
  }

  // ── Relationships per object approaching 40-relationship limit ────────────────
  const REL_LIMIT = 40;
  const relationshipsPerObject: any[] = (data as any).relationshipsPerObject || [];
  relationshipsPerObject.forEach((obj: any) => {
    const count = obj.relCount || obj.expr0 || 0;
    const objName = (obj.EntityDefinition && obj.EntityDefinition.QualifiedApiName) || obj.EntityDefinitionId || 'Unknown Object';
    const pct = Math.round((count / REL_LIMIT) * 100);
    if (pct >= 50) {
      const relSeverity = pct >= 90 ? 'critical' : pct >= 75 ? 'high' : 'medium';
      items.push(createDebtItem('orgLimits', relSeverity,
        `${objName}: ${count} Relationship Fields (${pct}% of 40-Relationship Limit)`,
        'Each object supports a maximum of 40 relationship fields. Continued growth without review will eventually cause deployment failures.',
        'Audit relationship fields on this object. Remove unused lookups and review whether all relationships are still actively used.',
        { object: objName, count }));
    }
  });

  // ── Custom profiles approaching edition limit ─────────────────────────────────
  const customProfiles: any[] = (data as any).customProfiles || [];
  const customProfileCount = customProfiles.length;
  if (customProfileCount > 0) {
    const PROFILE_LIMIT = 1500;
    const profilePct = Math.round((customProfileCount / PROFILE_LIMIT) * 100);
    const profileRecords = customProfiles.map((p: any) => ({ name: p.Name || p.Id || 'Unknown' }));
    if (profilePct >= 50) {
      const profSeverity = profilePct >= 90 ? 'critical' : profilePct >= 75 ? 'high' : 'medium';
      items.push(createDebtItem('orgLimits', profSeverity,
        `${customProfileCount} Custom Profiles — ${profilePct}% of ~1,500 Limit`,
        'Enterprise Edition orgs have a soft limit of approximately 1,500 custom profiles. High profile counts increase maintenance overhead and permission evaluation time.',
        'Consolidate profiles with identical permissions into a single base profile with permission sets for variations. Adopt a permission set-centric model to reduce profile sprawl.',
        { records: profileRecords }));
    }
  }

  // ── Sharing rules per object approaching 300-rule limit ───────────────────────
  const SHARING_RULE_LIMIT = 300;
  const sharingRulesPerObject: any[] = (data as any).sharingRulesPerObject || [];
  sharingRulesPerObject.forEach((obj: any) => {
    const count = obj.ruleCount || obj.expr0 || 0;
    const objName = obj.SobjectType || 'Unknown Object';
    const pct = Math.round((count / SHARING_RULE_LIMIT) * 100);
    if (pct >= 50) {
      const srSeverity = pct >= 90 ? 'critical' : pct >= 75 ? 'high' : 'medium';
      items.push(createDebtItem('orgLimits', srSeverity,
        `${objName}: ${count} Sharing Rules (${pct}% of 300-Rule Limit)`,
        'Salesforce enforces a limit of 300 sharing rules per object. Continued growth without review will eventually prevent new sharing rules from being created.',
        'Review and consolidate sharing rules for this object. Combine criteria-based rules with overlapping conditions. Evaluate role hierarchy and manual sharing as alternatives.',
        { object: objName, count }));
    }
  });

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Org Limits',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessDuplicateRules(data: DuplicateRulesData): CategoryScore {
  const items: DebtItem[] = [];

  const inactiveRules = data.duplicateRules.filter((r: any) => !r.IsActive);
  if (data.duplicateRules.length === 0) {
    items.push(createDebtItem('duplicateRules', 'high', 'No Duplicate Rules Configured',
      'Without duplicate rules, duplicate records accumulate silently and degrade data quality.',
      'Create duplicate rules for Account, Contact, and Lead using standard or custom matching rules.'));
  } else if (inactiveRules.length > 0) {
    items.push(createDebtItem('duplicateRules', 'medium', `${inactiveRules.length} Inactive Duplicate Rules`,
      'Inactive duplicate rules provide no protection against duplicates.',
      'Activate all duplicate rules or delete ones that are no longer relevant.',
      { count: inactiveRules.length }));
  }

  if (data.matchingRules.length === 0) {
    items.push(createDebtItem('duplicateRules', 'high', 'No Matching Rules Configured',
      'Matching rules define how Salesforce identifies duplicates. Without them, duplicate detection cannot function.',
      'Create matching rules for the key objects your org uses (Account, Contact, Lead).'));
  }

  const undocumented = data.duplicateRules.filter((r: any) => !r.Description || r.Description.trim() === '');
  if (undocumented.length > 0) {
    items.push(createDebtItem('duplicateRules', 'low', `${undocumented.length} Duplicate Rules Without Descriptions`,
      'Undocumented rules make it hard to audit or modify duplicate prevention logic.',
      'Add descriptions explaining the business purpose of each duplicate rule.',
      { count: undocumented.length }));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Duplicate & Matching Rules', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessReportsDashboards(data: ReportsDashboardsData): CategoryScore {
  const items: DebtItem[] = [];

  const staleReportCount = (data as any).staleReportsCount ?? data.staleReports.length;
  const staleReportPct = data.totalReports > 0 ? Math.round((staleReportCount / data.totalReports) * 100) : 0;
  if (staleReportCount > 50) {
    items.push(createDebtItem('reportsDashboards', staleReportPct > 50 ? 'high' : 'medium',
      `${staleReportCount} Reports Not Run in 6+ Months (${staleReportPct}% of total)`,
      'Stale reports waste storage and clutter the org. Users may rely on outdated data if they run them.',
      'Delete or archive reports not run in over 6 months. Review report ownership and establish a cleanup cadence.',
      { count: staleReportCount, total: data.totalReports }));
  }

  const staleDashCount = (data as any).staleDashboardsCount ?? data.staleDashboards.length;
  const staleDashPct = data.totalDashboards > 0 ? Math.round((staleDashCount / data.totalDashboards) * 100) : 0;
  if (staleDashCount > 20) {
    items.push(createDebtItem('reportsDashboards', staleDashPct > 50 ? 'high' : 'medium',
      `${staleDashCount} Dashboards Not Viewed in 6+ Months (${staleDashPct}% of total)`,
      'Unused dashboards indicate abandoned initiatives or poor adoption.',
      'Delete dashboards not viewed in 6 months. Consolidate active dashboards by team or function.',
      { count: staleDashCount, total: data.totalDashboards }));
  }

  if (data.totalReports > 2000) {
    items.push(createDebtItem('reportsDashboards', 'medium', `${data.totalReports} Total Reports in Org`,
      'An extremely high report count is difficult to govern and slows report folder navigation.',
      'Implement a report governance policy. Set report retention rules and assign owners.',
      { total: data.totalReports }));
  }

  // Reports in personal folders — invisible to team, lost when user leaves
  const personalCount = (data as any).personalFolderReportCount || 0;
  if (personalCount > 0) {
    items.push(createDebtItem('reportsDashboards', 'medium',
      `${personalCount} Report${personalCount !== 1 ? 's' : ''} Stored in Personal Folders`,
      `${personalCount} report${personalCount !== 1 ? 's' : ''} are saved in personal "My Personal Custom Reports" folders. These are invisible to other users — if the owner leaves or is deactivated, the reports become inaccessible. The Salesforce Optimizer flagged personal-folder reports as governance debt.`,
      'Move reports from personal folders to shared folders accessible to the team. Establish a naming convention and shared folder structure to prevent future reports being saved privately.',
      { count: personalCount }));
  }

  // Reports owned by deactivated users — unmanageable orphans
  const reportsOwnedByInactive = (data as any).reportsOwnedByInactive || [];
  if (reportsOwnedByInactive.length > 0) {
    items.push(createDebtItem('reportsDashboards', 'high',
      `${reportsOwnedByInactive.length} Report${reportsOwnedByInactive.length !== 1 ? 's' : ''} Owned by Deactivated Users`,
      `${reportsOwnedByInactive.length} report${reportsOwnedByInactive.length !== 1 ? 's are' : ' is'} owned by deactivated users. These reports cannot be edited, scheduled, or managed by the owner and will become inaccessible if the user record is deleted. Scheduled reports will silently stop running.`,
      'Reassign reports owned by deactivated users to an active user or a public group. Use the Mass Transfer Records tool or a one-off Data Loader export/import to bulk reassign.',
      { records: reportsOwnedByInactive.slice(0, 50).map((r: any) => ({ name: r.Name, detail: `Owner: ${r.Owner?.Name || r.OwnerId} — deactivated` })) }
    ));
  }

  // Dashboards owned by deactivated users
  const dashboardsOwnedByInactive = (data as any).dashboardsOwnedByInactive || [];
  if (dashboardsOwnedByInactive.length > 0) {
    items.push(createDebtItem('reportsDashboards', 'high',
      `${dashboardsOwnedByInactive.length} Dashboard${dashboardsOwnedByInactive.length !== 1 ? 's' : ''} Owned by Deactivated Users`,
      `${dashboardsOwnedByInactive.length} dashboard${dashboardsOwnedByInactive.length !== 1 ? 's are' : ' is'} owned by deactivated users. These dashboards cannot be refreshed, edited, or scheduled. Dynamic dashboards that run as the owner will fail silently.`,
      'Reassign dashboards to an active user. For dynamic dashboards, verify the running user is also updated to an active account.',
      { records: dashboardsOwnedByInactive.slice(0, 50).map((r: any) => ({ name: r.Title, detail: `Owner: ${r.Owner?.Name || r.OwnerId} — deactivated` })) }
    ));
  }

  // Custom Report Types with no reports built on them
  const unusedCRTs = (data as any).unusedCustomReportTypes || [];
  if (unusedCRTs.length > 0) {
    items.push(createDebtItem('reportsDashboards', 'low',
      `${unusedCRTs.length} Custom Report Type${unusedCRTs.length !== 1 ? 's' : ''} With No Reports Built on Them`,
      `${unusedCRTs.length} custom report type${unusedCRTs.length !== 1 ? 's' : ''} exist but have no reports using them. Unused Custom Report Types (CRTs) clutter the report builder and may represent abandoned configurations or superseded data models. The Salesforce Optimizer highlighted this.`,
      'Delete Custom Report Types that have no associated reports after confirming they are not actively being built on. Document retained CRTs with a description explaining their purpose.',
      { records: unusedCRTs.slice(0, 50).map((r: any) => ({ name: r.Label || r.DeveloperName, detail: 'Custom Report Type — no reports found' })) }));
  }

  // Dashboards never viewed
  const dashboardsNeverViewedCount = (data as any).dashboardsNeverViewedCount || 0;
  if (dashboardsNeverViewedCount > 0) {
    items.push(createDebtItem('reportsDashboards', 'low',
      `${dashboardsNeverViewedCount} Dashboard${dashboardsNeverViewedCount !== 1 ? 's' : ''} Have Never Been Viewed`,
      `${dashboardsNeverViewedCount} dashboard${dashboardsNeverViewedCount !== 1 ? 's have' : ' has'} no LastViewedDate on record, meaning they have never been opened since being created (or since view tracking began). Unviewed dashboards represent wasted build effort and clutter the dashboard library, making it harder for users to find useful analytics.`,
      'Review unviewed dashboards with their owners. Delete dashboards that were created as drafts, duplicates, or prototypes. Consider hiding dashboards that serve niche purposes in private or restricted-access folders rather than leaving them in shared folders.',
      { count: dashboardsNeverViewedCount }
    ));
  }

  // Reports never run — created but never executed
  const reportsNeverRun = (data as any).reportsNeverRun || [];
  if (reportsNeverRun.length > 0) {
    items.push(createDebtItem('reportsDashboards', 'low',
      `${reportsNeverRun.length} Report${reportsNeverRun.length !== 1 ? 's' : ''} Never Run`,
      `${reportsNeverRun.length} report${reportsNeverRun.length !== 1 ? 's have' : ' has'} never been run since being created. These are dead reports that consume storage and clutter report folders, making it harder to find actively used reports.`,
      'Audit never-run reports. Delete those that are clearly obsolete. Move useful-but-unrun reports to an archive folder for review.',
      { records: reportsNeverRun.slice(0, 50).map((r: any) => ({ name: r.Name, detail: r.FolderName || 'Unknown folder' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Reports & Dashboards', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessEmailTemplates(data: EmailTemplatesData): CategoryScore {
  const items: DebtItem[] = [];

  if (data.classicTemplates.length > 0) {
    items.push(createDebtItem('emailTemplates', 'medium',
      `${data.classicTemplates.length} Classic (Non-Lightning) Email Templates`,
      'Classic email templates (Text, HTML, Visualforce) are legacy and do not support modern branding or responsive design.',
      'Migrate Classic templates to Lightning Email Templates (custom3 type) for consistent branding and drag-and-drop editing.',
      { count: data.classicTemplates.length }));
  }

  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
  const allTemplates = [...data.classicTemplates, ...data.lightningTemplates];
  const staleTemplates = allTemplates.filter((t: any) => t.LastModifiedDate && new Date(t.LastModifiedDate) < twoYearsAgo);
  if (staleTemplates.length > 0) {
    items.push(createDebtItem('emailTemplates', 'low',
      `${staleTemplates.length} Email Templates Not Modified in 2+ Years`,
      'Stale templates may contain outdated branding, links, or messaging.',
      'Review templates not updated in 2 years. Archive or delete those no longer in use.',
      { count: staleTemplates.length }));
  }

  if (allTemplates.length === 0) {
    items.push(createDebtItem('emailTemplates', 'low', 'No Email Templates Found',
      'No email templates detected. If email is used in automation or Service Cloud, templates should be standardized.',
      'Create and standardize Lightning Email Templates for common communications.'));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Email Templates', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessPlatformEvents(data: PlatformEventsData): CategoryScore {
  const items: DebtItem[] = [];

  // A platform event channel has no subscriber if it has no CometD/streaming subscriber AND
  // no Apex trigger consuming it. EventBusSubscriber only tracks CometD clients — Apex triggers
  // on __e objects are the most common consumer pattern and must be cross-checked separately.
  const apexConsumedEvents = new Set((data as any).apexConsumedEvents || []);
  const unsubscribedEvents = data.platformEvents.filter((pe: any) => {
    const apiName = pe.DeveloperName;
    // Check both streaming subscribers and Apex trigger consumers
    const hasStreamingSub = data.eventBusSubscribers.some((s: any) => s.ExternalId && s.ExternalId.includes(apiName));
    const hasApexTrigger = apexConsumedEvents.has(apiName + '__e') || apexConsumedEvents.has(apiName);
    return !hasStreamingSub && !hasApexTrigger;
  });
  if (data.platformEvents.length > 0 && unsubscribedEvents.length > 0) {
    items.push(createDebtItem('platformEvents', 'high',
      `${unsubscribedEvents.length} Platform Event Channel${unsubscribedEvents.length !== 1 ? 's' : ''} with No Active Subscribers`,
      'These platform event channels have no CometD/streaming subscribers and no Apex trigger consumers. Events being published to them are going unprocessed — wasted processing and potential daily event limit consumption.',
      'Audit platform event usage. Remove event channels no longer consumed, or wire up the missing subscriber (Apex trigger or CometD client).',
      { records: unsubscribedEvents.slice(0, 20).map((pe: any) => ({ name: pe.DeveloperName, detail: 'No streaming subscriber or Apex trigger consumer found' })) }));
  }

  if (data.cdcEntities.length > 20) {
    items.push(createDebtItem('platformEvents', 'medium',
      `${data.cdcEntities.length} Change Data Capture Entities Enabled`,
      'A high number of CDC entities increases event volume and may push the org toward daily event limits.',
      'Enable CDC only for objects with active consumers. Review and disable unused CDC entities.',
      { count: data.cdcEntities.length }));
  }

  const managedPeCount = (data as any).managedPlatformEventCount || 0;
  if (data.platformEvents.length === 0 && data.cdcEntities.length === 0 && managedPeCount === 0) {
    items.push(createDebtItem('platformEvents', 'low', 'No Platform Events or CDC Configured',
      'No custom Platform Events, Change Data Capture entities, or managed-package Platform Event objects were detected. This is informational — not a debt item unless integrations require real-time events.',
      'Consider Platform Events for loosely-coupled integrations as a modern alternative to polling APIs.'));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Platform Events & CDC', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessManagedPackages(data: ManagedPackagesData): CategoryScore {
  const items: DebtItem[] = [];

  if (data.packages.length > 20) {
    items.push(createDebtItem('managedPackages', 'medium',
      `${data.packages.length} Managed Packages Installed`,
      'A high number of installed packages increases org complexity and the risk of conflicts, governor limit pressure, and security exposure.',
      'Audit installed packages. Uninstall any that are unused or have been replaced.',
      { count: data.packages.length }));
  }

  const betaPackages = data.packages.filter((p: any) => p.SubscriberPackageVersion?.ReleaseState === 'Beta');
  if (betaPackages.length > 0) {
    items.push(createDebtItem('managedPackages', 'high',
      `${betaPackages.length} Beta Managed Packages Installed in Org`,
      'Beta packages are not supported for production use and may be unstable.',
      'Replace beta packages with GA versions or remove if no longer needed.',
      { records: betaPackages.map((p:any) => ({ name: p.SubscriberPackage?.Name, detail: `v${p.SubscriberPackageVersion?.MajorVersion}.${p.SubscriberPackageVersion?.MinorVersion}.${p.SubscriberPackageVersion?.PatchVersion} · Beta` })) }));
  }

  if (data.packages.length > 0) {
    items.push(createDebtItem('managedPackages', 'low',
      `${data.packages.length} Managed Packages — Review for Currency`,
      'Installed packages should be kept up to date to receive security patches and stay compatible with Salesforce releases.',
      'Check each package version against the AppExchange listing. Subscribe to release notes for critical packages.',
      { records: data.packages.map((p:any) => ({ name: p.SubscriberPackage?.Name, detail: `v${p.SubscriberPackageVersion?.MajorVersion}.${p.SubscriberPackageVersion?.MinorVersion}.${p.SubscriberPackageVersion?.PatchVersion} · ${p.SubscriberPackageVersion?.ReleaseState}` })) }));
  }

  // Packages with no active licensed users
  const unusedPackages = (data as any).unusedPackages || [];
  if (unusedPackages.length > 0) {
    items.push(createDebtItem('managedPackages', 'medium',
      `${unusedPackages.length} Managed Package${unusedPackages.length !== 1 ? 's' : ''} With No Active Licensed Users`,
      `${unusedPackages.length} installed managed package${unusedPackages.length !== 1 ? 's have' : ' has'} licenses assigned but no users with recent activity. Unused packages still count against your org's component limits, may slow deployments, and are a source of dependency errors if their objects appear in reports, list views, or dependent code.`,
      'Confirm with business stakeholders whether each unused package is still required. Uninstall packages that are no longer needed. For packages retained for occasional use, consolidate licenses to the minimum required.',
      { records: unusedPackages.slice(0, 20).map((p: any) => ({ name: p.name, detail: `${p.total} licenses — 0 recently active users` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Managed Packages', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessCustomMetadata(data: CustomMetadataData): CategoryScore {
  const items: DebtItem[] = [];

  if (data.customSettings.length > 0) {
    items.push(createDebtItem('customMetadata', 'medium',
      `${data.customSettings.length} Custom Settings in Use`,
      'Custom Settings are a legacy configuration pattern. Custom Metadata Types are the modern replacement — they support deployment via change sets and packages.',
      'Migrate Custom Settings to Custom Metadata Types wherever they store org-wide or profile-level configuration.',
      { records: data.customSettings.map((s:any) => ({ name: s.DeveloperName, detail: s.CustomSettingsType || 'Custom Setting' })) }));
  }

  const undocumentedSettings = data.customSettings.filter((s: any) => !s.Description || s.Description.trim() === '');
  if (undocumentedSettings.length > 0) {
    items.push(createDebtItem('customMetadata', 'low',
      `${undocumentedSettings.length} Custom Settings Without Descriptions`,
      'Undocumented Custom Settings make it impossible to audit their purpose during deployments.',
      'Add descriptions to all Custom Settings explaining their purpose and valid value ranges.',
      { count: undocumentedSettings.length }));
  }

  if (data.customSettings.length > 0 && data.customMetadataTypes.length === 0) {
    items.push(createDebtItem('customMetadata', 'medium',
      'No Custom Metadata Types Found — All Config Uses Custom Settings',
      'The org relies entirely on Custom Settings for configuration, missing deployment and packaging benefits of Custom Metadata Types.',
      'Begin migrating new configuration patterns to Custom Metadata Types. Prioritize settings used in multi-environment deployments.'));
  }

  // Custom Metadata Types with no records
  const emptyCustomMetadataTypes = (data as any).emptyCustomMetadataTypes || [];
  if (emptyCustomMetadataTypes.length > 0) {
    items.push(createDebtItem('customMetadata', 'low',
      `${emptyCustomMetadataTypes.length} Custom Metadata Type${emptyCustomMetadataTypes.length !== 1 ? 's' : ''} Have No Records`,
      `${emptyCustomMetadataTypes.length} Custom Metadata Type${emptyCustomMetadataTypes.length !== 1 ? 's were' : ' was'} created but contain no records. Empty CMTs provide no runtime value and may represent abandoned feature work, failed migrations, or placeholder types that were never populated.`,
      'Review empty Custom Metadata Types with the teams that created them. Delete types that are no longer needed to reduce schema clutter. If the type is still planned for use, add a description explaining its intended purpose and timeline.',
      { records: emptyCustomMetadataTypes.slice(0, 30).map((t: any) => ({ name: t.QualifiedApiName || t.DeveloperName, detail: 'Custom Metadata Type — 0 records' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Custom Metadata & Settings', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessRecordTypesLayouts(data: RecordTypesLayoutsData): CategoryScore {
  const items: DebtItem[] = [];

  const inactiveRT = data.recordTypes.filter((rt: any) => !rt.IsActive);
  if (inactiveRT.length > 0) {
    items.push(createDebtItem('recordTypesLayouts', 'medium',
      `${inactiveRT.length} Inactive Record Types`,
      'Inactive record types create noise in setup and may still be referenced by flows or assignment rules.',
      'Delete inactive record types after confirming no automation references them.',
      { records: inactiveRT.map((rt:any) => ({ name: rt.Name, detail: rt.SobjectType })) }));
  }

  if (data.recordTypes.length > 100) {
    items.push(createDebtItem('recordTypesLayouts', 'medium',
      `${data.recordTypes.length} Custom Record Types Across Org`,
      'A very high record type count indicates complexity that can make page layouts, profiles, and automation hard to manage.',
      'Audit record types for each object. Consolidate where minor variations can be handled with picklist values.',
      { count: data.recordTypes.length }));
  }

  const undocumentedRT = data.recordTypes.filter((rt: any) => !rt.Description || rt.Description.trim() === '');
  if (undocumentedRT.length > 10) {
    items.push(createDebtItem('recordTypesLayouts', 'low',
      `${undocumentedRT.length} Record Types Without Descriptions`,
      'Undocumented record types make it hard to understand their business purpose during audits.',
      'Add descriptions to all record types explaining the business scenario they represent.',
      { count: undocumentedRT.length }));
  }

  if (data.pageLayouts.length > 100) {
    items.push(createDebtItem('recordTypesLayouts', 'medium',
      `${data.pageLayouts.length} Page Layouts Configured`,
      'Excessive page layouts are hard to maintain and keep in sync as objects evolve.',
      'Consolidate page layouts. Consider Dynamic Forms on Lightning pages to replace layout proliferation.',
      { count: data.pageLayouts.length }));
  }

  // Orphaned page layouts — not assigned to any profile or record type
  const orphanedLayouts = (data as any).orphanedLayouts || [];
  if (orphanedLayouts.length > 0) {
    items.push(createDebtItem('recordTypesLayouts', 'medium',
      `${orphanedLayouts.length} Page Layout${orphanedLayouts.length !== 1 ? 's' : ''} Not Assigned to Any Profile or Record Type`,
      `${orphanedLayouts.length} page layout${orphanedLayouts.length !== 1 ? 's' : ''} exist but are not assigned to any profile or record type — they are unreachable by any user. Orphaned layouts waste maintenance effort and confuse administrators during audits. The Salesforce Optimizer flagged unassigned page layouts.`,
      'Delete orphaned page layouts after confirming they are not referenced in any automation. Use Setup → Object Manager → [Object] → Page Layout Assignment to review assignments.',
      { records: orphanedLayouts.slice(0, 50).map((l: any) => ({ name: l.Name, detail: l.EntityDefinitionId || 'Page layout — no profile or record type assignment' })) }));
  }

  const layoutFieldCounts = (data as any).layoutFieldCounts as Record<string, number> | undefined;
  if (layoutFieldCounts) {
    const bloatedLayouts = (data.pageLayouts as any[])
      .map((l: any) => ({ name: l.Name, fieldCount: layoutFieldCounts[l.Id] || 0, object: l.EntityDefinitionId }))
      .filter(l => l.fieldCount >= 75)
      .sort((a, b) => b.fieldCount - a.fieldCount);
    if (bloatedLayouts.length > 0) {
      const hasHigh = bloatedLayouts.some(l => l.fieldCount >= 100);
      items.push(createDebtItem('recordTypesLayouts', hasHigh ? 'high' : 'medium',
        `${bloatedLayouts.length} Page Layout${bloatedLayouts.length !== 1 ? 's' : ''} With Excessive Field Count`,
        `${bloatedLayouts.length} page layout${bloatedLayouts.length !== 1 ? 's' : ''} have an unusually high number of fields. Overloaded layouts degrade page load performance, overwhelm users, and make Lightning Experience adoption harder.`,
        'Refactor bloated layouts using Dynamic Forms — move fields to visibility-conditioned components. Remove fields users rarely need and replace with related lists or Quick Actions.',
        { records: bloatedLayouts.slice(0, 50).map(l => ({ name: l.name, detail: `${l.fieldCount} fields — ${l.object || 'unknown object'}` })) }));
    }
  }

  const lowAdoptionPages = data.lowAdoptionPages || [];
  if (lowAdoptionPages.length > 3) {
    items.push(createDebtItem('recordTypesLayouts', 'low',
      `${lowAdoptionPages.length} Lightning Page${lowAdoptionPages.length !== 1 ? 's' : ''} With No Views in Last 30 Days`,
      `${lowAdoptionPages.length} Lightning page${lowAdoptionPages.length !== 1 ? 's have' : ' has'} had zero views in the last 30 days. Unused pages accumulate over time, complicating App Builder navigation and making it harder to identify which pages are production-active.`,
      'Review each page in App Builder. Delete pages that are no longer assigned to any app, profile, or record type. Archive pages for seasonal or project-specific use cases by cloning them before deletion.',
      { records: lowAdoptionPages.slice(0, 50).map((p: any) => ({ name: p.label || p.name, detail: `${p.type}${p.object ? ' — ' + p.object : ''} — no views in 30 days` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Record Types & Page Layouts', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessEinsteinAI(data: EinsteinAIData): CategoryScore {
  const items: DebtItem[] = [];

  const settings: Record<string, string> = {};
  (data.einsteinSettings || []).forEach((s: any) => { settings[s.SettingName] = s.SettingValue; });

  // Detect Einstein/Agentforce via multiple signals — OrganizationSetting returns no rows
  // in many orgs, so also check BotDefinition, BotTopicDefinition, and PromptTemplate
  // as reliable indicators that Einstein/Agentforce is in active use.
  const agentTopicCountEin = data.agentTopicCount || 0;
  const botsCountEin = ((data.bots as any[]) || []).length;
  const promptCountEin = (data.promptTemplates || []).length;
  const einsteinEnabled = settings['EinsteinGptEnabled'] === 'true' ||
    settings['AgentforceEnabled'] === 'true' ||
    agentTopicCountEin > 0 ||
    botsCountEin > 0 ||
    promptCountEin > 0;
  if (!einsteinEnabled) {
    items.push(createDebtItem('einsteinAI', 'low',
      'Einstein Generative AI / Agentforce Not Enabled',
      'No Einstein Generative AI settings, Agentforce agents, bot definitions, or prompt templates were found in this org.',
      'Enable Einstein Generative AI in Setup if the org has the required licenses. Evaluate Agentforce for automation use cases.'));
  }

  if (einsteinEnabled && data.promptTemplates.length === 0) {
    items.push(createDebtItem('einsteinAI', 'medium',
      'Einstein Enabled but No Prompt Templates Configured',
      'Einstein features are active but no prompt templates are defined, suggesting AI features are enabled but not implemented.',
      'Either configure prompt templates for your AI use cases or disable unused Einstein features to reduce confusion.'));
  }

  if (data.bots && (data.bots as any[]).length > 0) {
    const inactiveBots = (data.bots as any[]).filter((b: any) => b.Status !== 'Active');
    if (inactiveBots.length > 0) {
      items.push(createDebtItem('einsteinAI', 'medium',
        `${inactiveBots.length} Inactive Bot/Agent Definitions`,
        'Inactive bots or Agentforce agent definitions indicate abandoned AI implementations.',
        'Delete inactive bot definitions that are not planned for reactivation to keep the org clean.',
        { records: inactiveBots.map((b:any) => ({ name: b.DeveloperName, detail: b.Status })) }));
    }
  }

  if (einsteinEnabled && data.promptTemplates.length === 0 && (!data.bots || (data.bots as any[]).length === 0)) {
    items.push(createDebtItem('einsteinAI', 'low',
      'Einstein/Agentforce Enabled but No Implementation Found',
      'AI features are enabled but no prompt templates or agents are configured. License may be unused.',
      'Evaluate current Einstein license utilisation. Plan AI use cases or discuss with Salesforce if licenses can be reallocated.'));
  }

  // EIN-1: Einstein features licensed but no AiApplication active
  const aiApplications = (data.aiApplications || []);
  const activeAiApps = aiApplications.filter((a: any) => a.Status === 'Active');
  if (aiApplications.length > 0 && activeAiApps.length === 0) {
    items.push(createDebtItem('einsteinAI', 'medium',
      `${aiApplications.length} Einstein AI Application${aiApplications.length !== 1 ? 's' : ''} Exist but None Are Active — License Unused`,
      'Einstein AI Applications are configured but none are in Active status. Features are licensed but not delivering value.',
      'Activate Einstein AI Applications in Setup → Einstein → AI Applications. Review each application\'s configuration and training data requirements.',
      { records: aiApplications.map((a: any) => ({ name: a.DeveloperName, detail: `Status: ${a.Status}` })) }));
  }

  // EIN-2: Einstein Case Classification — insufficient training data
  const caseClassificationApps = aiApplications.filter((a: any) =>
    a.DeveloperName && a.DeveloperName.toLowerCase().includes('classification')
  );
  if (caseClassificationApps.length > 0 && (data.recentClosedCaseCount || 0) < 1000) {
    items.push(createDebtItem('einsteinAI', 'high',
      `Einstein Case Classification Active but Only ${data.recentClosedCaseCount || 0} Closed Cases in the Past Year — Insufficient Training Data`,
      'Salesforce requires approximately 1,000+ closed cases with the target fields populated to train an accurate classification model. Low case volume produces low-confidence predictions that agents learn to ignore.',
      'Pause Einstein Case Classification until sufficient case history accumulates. Focus on ensuring target fields (Type, Reason, Priority) are consistently populated on all closed cases.',
      { count: data.recentClosedCaseCount || 0 }));
  }

  // EIN-3: Agentforce enabled but no Agent Topics defined
  const agentTopicCount = data.agentTopicCount || 0;
  const agentActionCount = data.agentActionCount || 0;
  if (einsteinEnabled && agentTopicCount === 0 && (data.bots || []).length > 0) {
    items.push(createDebtItem('einsteinAI', 'high',
      'Agentforce Bots Exist but No Agent Topics Configured',
      'Agentforce agents require Topics to define their scope of responsibility. Bots without Topics cannot understand what they are supposed to handle and default to generic fallback responses, failing to deflect any cases.',
      'Create Agent Topics in Setup → Agentforce → Topics for each domain the agent should handle (e.g., "Order Status", "Password Reset"). Each topic needs a description, classification instructions, and associated actions.',
      { botCount: (data.bots || []).length }
    ));
  }

  // EIN-4: Agentforce topics exist but no Actions
  if (einsteinEnabled && agentTopicCount > 0 && agentActionCount === 0) {
    items.push(createDebtItem('einsteinAI', 'high',
      `${agentTopicCount} Agentforce Topic${agentTopicCount !== 1 ? 's' : ''} Configured but No Agent Actions Defined`,
      'Agent Topics define what an agent can discuss but Actions define what it can do. Topics without Actions produce a conversational agent that can acknowledge requests but cannot execute any tasks.',
      'Create Agent Actions in Setup → Agentforce → Actions for each capability the agent should perform (e.g., "Get Case Status", "Create Return"). Link actions to the appropriate Topics.',
      { topicCount: agentTopicCount }
    ));
  }

  // EIN-5: Einstein/Agentforce enabled but Data Cloud not connected
  if (einsteinEnabled && !data.dataCloudConnected && (data.bots || []).length > 0) {
    items.push(createDebtItem('einsteinAI', 'medium',
      'Agentforce Active but Data Cloud Not Connected — AI Running on Incomplete Customer Data',
      'Agentforce agents without Data Cloud access can only use Salesforce CRM data for grounding. Data Cloud provides unified customer profiles (web behavior, purchase history, third-party data) that significantly improve response relevance and personalization.',
      'Connect Data Cloud to the org in Setup → Data Cloud. Create Data Cloud data streams for key customer data sources. Use Data Cloud segments and calculated insights as grounding context for Agentforce agents.',
      {}
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Einstein & AI Usage', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}


export function assessExperienceCloud(data: ExperienceCloudData): CategoryScore {
  const items: DebtItem[] = [];

  const activeSites = (data.sites || []).filter((s: any) => s.Status === 'Active');
  const allNetworks = data.networks || [];
  const customDomains = data.customDomains || [];

  // 1. Aura-based templates still in use — LWR templates always contain 'lwr' in their API name
  // Known Aura/legacy templates: aloha, kokua, nto, oob, partner_central, salesforce_tabs+visualforce
  const LEGACY_AURA_TEMPLATES = ['aloha', 'kokua', 'nto', 'oob', 'partner_central', 'salesforce_tabs'];
  const liveNetworks = allNetworks.filter((n: any) => n.Status === 'Live' || n.Status === 'Active');
  const legacyTemplateSites = liveNetworks.filter((n: any) => {
    if (!n.Template) return false;
    const t = n.Template.toLowerCase();
    if (t.includes('lwr')) return false; // LWR — not legacy
    return LEGACY_AURA_TEMPLATES.some(legacy => t.includes(legacy));
  });
  if (legacyTemplateSites.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${legacyTemplateSites.length} Experience Site${legacyTemplateSites.length !== 1 ? 's' : ''} Using Legacy Aura Template`,
      'Aura-based Experience Cloud templates (aloha, kokua, nto, oob, partner_central) are legacy. LWR (Lightning Web Runtime) sites load significantly faster — Salesforce benchmarks show 2-3x improvement — and are the only template type receiving new feature investment.',
      'Plan migration to an LWR-based template. Use Build Your Own (LWR) for custom portals or a Salesforce-provided LWR template where available. Test all custom Aura components before migration — they require conversion to LWC.',
      { records: legacyTemplateSites.map((n:any) => ({ name: n.Name, detail: n.Template || 'Aura template' })) }));
  }

  // 1b. Sites with no Template value — unknown/undetectable type
  const unknownTemplateSites = liveNetworks.filter((n: any) => !n.Template);
  if (unknownTemplateSites.length > 0 && legacyTemplateSites.length === 0) {
    // Only flag if we couldn't detect any legacy sites — avoids double-noise
    items.push(createDebtItem('experienceCloud', 'low',
      `${unknownTemplateSites.length} Live Site${unknownTemplateSites.length !== 1 ? 's' : ''} with Unknown Template Type`,
      'Template type could not be determined for these live sites. This may indicate a custom or undocumented template.',
      'Verify the template type in Experience Builder → Administration → Template. Confirm whether it is LWR-based.',
      { records: unknownTemplateSites.map((n:any) => ({ name: n.Name, detail: 'Template not returned' })) }));
  }

  // 2. Inactive / draft sites never published (stale config)
  const inactiveSites = (data.sites || []).filter((s: any) => s.Status !== 'Active');
  if (inactiveSites.length > 0) {
    items.push(createDebtItem('experienceCloud', 'low',
      `${inactiveSites.length} Inactive/Draft Experience Cloud Sites`,
      'Sites that were never published or are no longer active remain in the org as configuration debt.',
      'Delete or archive inactive sites that are no longer needed to keep the org clean.',
      { records: inactiveSites.map((s:any) => ({ name: s.Name, detail: s.Status })) }));
  }

  // 3. Self-registration enabled (governance/spam risk)
  const selfRegNetworks = allNetworks.filter((n: any) => n.SelfRegistrationEnabled === true);
  if (selfRegNetworks.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${selfRegNetworks.length} Sites with Self-Registration Enabled`,
      'Self-registration allows anyone on the internet to create an account. Without proper validation and approval workflows this can lead to spam accounts and unauthorized data access.',
      'Add reCAPTCHA, email domain restrictions, or an approval workflow. Ensure the self-registration Apex handler validates input and limits record access.',
      { records: selfRegNetworks.map((n:any) => ({ name: n.Name })) }));
  }

  // 4. Guest user access enabled on active sites
  const guestSites = activeSites.filter((s: any) => s.GuestUserId && s.GuestUser?.IsActive);
  if (guestSites.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${guestSites.length} Active Sites with Guest User Access`,
      'Guest users can access org data without authentication. Guest profiles are a frequent source of data exposure if OWD and sharing rules are not locked down.',
      'Audit the guest user profile on each site. Ensure sensitive objects are Private in OWD. Review all Apex, Flows, and Visualforce accessible to the guest profile.',
      { records: guestSites.map((s:any) => ({ name: s.Name, detail: s.GuestUser?.Name || 'Guest User' })) }));
  }

  // 5. Active sites without a custom domain (still on *.force.com or *.salesforce.com)
  // customDomains contains DomainSite records with SiteId, or fallback Domain records without SiteId
  const siteIdsWithCustomDomain = new Set(
    customDomains.filter((d: any) => d.SiteId).map((d: any) => d.SiteId)
  );
  // If DomainSite returned records but none have SiteId, the fallback Domain query was used — skip the check
  const canCheckCustomDomain = customDomains.length === 0 || customDomains.some((d: any) => d.SiteId !== undefined);
  const sitesWithoutCustomDomain = canCheckCustomDomain
    ? activeSites.filter((s: any) => !siteIdsWithCustomDomain.has(s.Id))
    : [];
  if (sitesWithoutCustomDomain.length > 0) {
    items.push(createDebtItem('experienceCloud', 'low',
      `${sitesWithoutCustomDomain.length} Active Sites Without a Custom Domain`,
      'Sites running on the default *.force.com or *.site.com domain look unprofessional and may trigger browser trust warnings for end users.',
      'Configure a branded custom domain in Setup → Domains. Apply an SSL certificate for the custom domain.',
      { records: sitesWithoutCustomDomain.map((s:any) => ({ name: s.Name })) }));
  }

  // 6. Too many active sites (governance flag)
  if (activeSites.length > 5) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${activeSites.length} Active Experience Cloud Sites — Review for Governance`,
      'A large number of active sites can indicate ungoverned proliferation. Each site introduces a guest profile, sharing model surface, and ongoing maintenance burden.',
      'Establish a site governance process. Consolidate sites where possible and ensure each active site has a named owner and documented purpose.',
      { count: activeSites.length }));
  }

  // 7. CDN not enabled on public-facing sites
  const publicSitesWithoutCdn = allNetworks.filter((n: any) =>
    n.Status === 'Live' && n.CdnBasedOnLocation === false
  );
  if (publicSitesWithoutCdn.length > 0) {
    items.push(createDebtItem('experienceCloud', 'low',
      `${publicSitesWithoutCdn.length} Live Sites Without CDN Enabled`,
      'CDN (Content Delivery Network) improves page load time for geographically distributed users by caching static assets closer to the visitor.',
      'Enable CDN in Experience Builder → Administration → General for each public-facing site.',
      { records: publicSitesWithoutCdn.map((n:any) => ({ name: n.Name })) }));
  }

  // 8. HTTPS not enforced on custom domains
  // Handle both DomainSite records (Domain.HttpsOption) and fallback Domain records (HttpsOption)
  const insecureDomains = customDomains.filter((d: any) => {
    const httpsOption = d.Domain?.HttpsOption ?? d.HttpsOption;
    return httpsOption !== undefined && httpsOption !== 'Required';
  });
  if (insecureDomains.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${insecureDomains.length} Custom Domains Without HTTPS Enforced`,
      'Allowing non-HTTPS connections exposes session tokens and data in transit.',
      'Set HTTPS Option to "Required" on all custom domains in Setup → Domains.',
      { records: insecureDomains.map((d:any) => ({
        name: d.Domain?.Domain ?? d.Domain,
        detail: `HTTPS: ${d.Domain?.HttpsOption ?? d.HttpsOption ?? 'Not Required'}`
      })) }));
  }

  // WCAG 2.2 Accessibility Release Updates — enforced Summer '26
  // Only fire when the Tooling API query confirmed release updates are available but not enabled.
  // data.wcagUpdatesActive === false means "query worked, not enabled". undefined/null means "query failed — skip".
  if (data.wcagUpdatesActive === false) {
    items.push(createDebtItem(
      'experienceCloud',
      'medium',
      'WCAG 2.2 Accessibility Release Updates Not Enabled',
      'Salesforce WCAG 2.2 accessibility Release Updates (Page Headers, Modal Windows, Date Pickers, Popovers, Utility Bars, Record Headers) are enforced in Summer \'26. Orgs that have not enabled them will have them force-applied, which may alter page layouts.',
      'Enable the chained WCAG 2.2 accessibility Release Updates in Setup → Release Updates in order: Update 1 first (Page Headers & Modals), then Update 2 (Date Pickers, Popovers, etc.). Test Experience Cloud pages and Lightning pages for layout changes before Summer \'26 enforcement.',
      {}
    ));
  }

  // Clickjack protection disabled — AllowAll
  const clickjackSites = (data.clickjackVulnerableSites || []);
  if (clickjackSites.length > 0) {
    items.push(createDebtItem('experienceCloud', 'critical',
      `${clickjackSites.length} Active Site${clickjackSites.length !== 1 ? 's' : ''} with Clickjack Protection Disabled (AllowAll)`,
      'Sites with Clickjack Protection set to AllowAll permit iframe embedding from any origin. This enables UI redressing / clickjacking attacks where malicious sites overlay your pages to steal clicks and credentials.',
      'Set Clickjack Protection to "Allow framing by same-origin sites only" or stricter on all active Sites in Setup → Sites. Review whether any legitimate integration requires iframe embedding.',
      { records: clickjackSites.map((s: any) => ({ name: s.Name, detail: 'ClickjackProtection = AllowAll — iframe embedding unrestricted' })) }));
  }

  // XSS protection disabled — applies to both Aura and LWR sites
  const xssNetworks = (data.xssUnprotectedNetworks || []);
  if (xssNetworks.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${xssNetworks.length} Live Experience Cloud Site${xssNetworks.length !== 1 ? 's' : ''} with Browser XSS Protection Disabled`,
      'Browser XSS Protection headers (X-XSS-Protection) are disabled on these sites. While modern browsers have built-in XSS mitigation, disabling this header reduces defense-in-depth for older browsers and is a common security baseline requirement.',
      'Enable Browser XSS Protection in Setup → Digital Experiences → All Sites → Workspaces → Administration → Security.',
      { records: xssNetworks.map((n: any) => ({
        name: n.Name,
        detail: n.Template ? `BrowserXssProtection = false · ${n.Template.toLowerCase().includes('lwr') ? 'LWR' : 'Aura'} template` : 'BrowserXssProtection = false'
      })) }));
  }

  // Content sniffing protection disabled — applies to both Aura and LWR sites
  const contentSniffNetworks = (data.contentSniffingUnprotectedNetworks || []);
  if (contentSniffNetworks.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${contentSniffNetworks.length} Live Experience Cloud Site${contentSniffNetworks.length !== 1 ? 's' : ''} with Content Sniffing Protection Disabled`,
      'Content Sniffing Protection (X-Content-Type-Options: nosniff) prevents browsers from MIME-sniffing responses away from the declared content type. Disabling this enables content injection attacks.',
      'Enable Content Sniffing Protection in Setup → Digital Experiences → All Sites → Workspaces → Administration → Security.',
      { records: contentSniffNetworks.map((n: any) => ({
        name: n.Name,
        detail: n.Template ? `ContentSniffingProtection = false · ${n.Template.toLowerCase().includes('lwr') ? 'LWR' : 'Aura'} template` : 'ContentSniffingProtection = false'
      })) }));
  }

  // ── Performance checks ────────────────────────────────────────────────────────

  // PERF-EC-1: Guest page caching disabled (Aura only — LWR uses platform CDN, not this field)
  const guestCacheDisabled = (data.guestCacheDisabledNetworks || []);
  if (guestCacheDisabled.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${guestCacheDisabled.length} Aura Site${guestCacheDisabled.length !== 1 ? 's' : ''} with Guest Page Caching Disabled`,
      `Guest page caching (GuestCacheMaxAge) is set to 0 on ${guestCacheDisabled.length} Aura-based site${guestCacheDisabled.length !== 1 ? 's' : ''}. Every unauthenticated page request hits Salesforce servers directly — no CDN edge caching occurs. This increases page load times for public visitors and consumes server capacity unnecessarily. LWR sites use platform CDN caching automatically and are not affected by this setting.`,
      'Set Guest Cache Max Age to a suitable value (e.g., 600 seconds / 10 minutes) in Experience Builder → Administration → Caching for each affected Aura site. For mostly-static pages, higher values (3600+) significantly reduce load times.',
      { records: guestCacheDisabled.map((n: any) => ({ name: n.Name, detail: `GuestCacheMaxAge = 0 · Aura template: ${n.Template || 'unknown'}` })) }
    ));
  }

  // PERF-EC-2: High FlexiPage count per site — large page trees slow LWR JS bundle loading
  const networkPageCounts = data.networkPageCounts || [];
  const allNetworkMap = new Map((data.networks || []).map((n: any) => [n.Id, n]));
  const highPageCountNetworks = networkPageCounts.filter((r: any) => r.count > 30);
  if (highPageCountNetworks.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${highPageCountNetworks.length} Site${highPageCountNetworks.length !== 1 ? 's' : ''} with More Than 30 Experience Builder Pages`,
      `Sites with large numbers of Experience Builder pages increase sitemap complexity, slow LWR JavaScript bundle generation, and make navigation governance difficult. Each page adds to the component graph that LWR must resolve at build time.`,
      'Audit all pages in Experience Builder. Archive or delete pages that are unpublished, duplicated, or no longer in use. Consider splitting very large sites into multiple purpose-specific sites.',
      { records: highPageCountNetworks.map((r: any) => {
        const n = allNetworkMap.get(r.networkId);
        return { name: n?.Name || r.networkId, detail: `${r.count} pages · ${n?.Template?.toLowerCase().includes('lwr') ? 'LWR' : 'Aura'} template` };
      }) }
    ));
  }

  // PERF-EC-3: Very large network member bases — search indexing and member-facing render lag
  const networkMemberCounts = data.networkMemberCounts || [];
  const largeNetworks = networkMemberCounts.filter((r: any) => r.count > 100000);
  if (largeNetworks.length > 0) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${largeNetworks.length} Experience Cloud Site${largeNetworks.length !== 1 ? 's' : ''} with Over 100,000 Members`,
      `Sites with very large member counts experience slower Knowledge search indexing, longer member login times, and increased risk of SOQL row limit errors in member-facing Apex and Flows. Salesforce recommends specific architectural patterns for high-scale communities.`,
      'Review member data model and sharing rules for large-scale sites. Use External Objects or Data Cloud for high-volume data rather than standard Salesforce objects. Enable search index optimization in Site Administration. Consider whether all members need full platform access vs. a lighter authenticated experience.',
      { records: largeNetworks.map((r: any) => {
        const n = allNetworkMap.get(r.networkId);
        return { name: n?.Name || r.networkId, detail: `${r.count.toLocaleString()} members` };
      }) }
    ));
  }

  // Experience Cloud users with System Administrator profile
  const communityUsersWithSysAdmin = (data as any).communityUsersWithSysAdmin || [];
  if (communityUsersWithSysAdmin.length > 0) {
    items.push(createDebtItem('experienceCloud', 'critical',
      `${communityUsersWithSysAdmin.length} Experience Cloud User${communityUsersWithSysAdmin.length !== 1 ? 's' : ''} Have System Administrator Profile`,
      `${communityUsersWithSysAdmin.length} Experience Cloud (community) user${communityUsersWithSysAdmin.length !== 1 ? 's are' : ' is'} assigned the System Administrator profile. This gives external users unrestricted access to all org data, configuration, and setup. This is a critical misconfiguration that bypasses all record-level and object-level security controls.`,
      'Remove the System Administrator profile from all Experience Cloud users immediately. Assign the minimum required community profile (e.g., Customer Community, Customer Community Plus, or a custom minimal profile). Audit what these users can currently access and review the audit trail for suspicious activity.',
      { records: communityUsersWithSysAdmin.slice(0, 30).map((u: any) => ({ name: u.Username || u.Name, detail: 'Experience Cloud user with System Administrator profile — critical access risk' })) }
    ));
  }

  // ── Guest profile data-leak checks ───────────────────────────────────────────

  // SEC-EC-1: View All Data / Modify All Data on guest profile
  const guestProfilesAllData = (data as any).guestProfilesAllData || [];
  if (guestProfilesAllData.length > 0) {
    const viewAll = guestProfilesAllData.filter((p: any) => p.PermissionsViewAllData);
    const modAll  = guestProfilesAllData.filter((p: any) => p.PermissionsModifyAllData);
    const label = [
      viewAll.length > 0 ? '"View All Data"' : '',
      modAll.length  > 0 ? '"Modify All Data"' : '',
    ].filter(Boolean).join(' and ');
    items.push(createDebtItem('experienceCloud', 'critical',
      `Guest User Profile Has ${label} Permission`,
      'A guest profile with View All Data or Modify All Data bypasses all object-level and record-level security. Any unauthenticated visitor to your Experience Cloud site can read or write every record in the org.',
      'Remove View All Data and Modify All Data from all guest profiles immediately. These permissions should never be granted to guest users. Use explicit object permissions and OWD to control what guests can access.',
      { records: guestProfilesAllData.map((p: any) => ({ name: p.Name, detail: [p.PermissionsViewAllData && 'ViewAllData', p.PermissionsModifyAllData && 'ModifyAllData'].filter(Boolean).join(', ') })) }
    ));
  }

  // SEC-EC-2: Guest profile has API Enabled
  const guestProfilesApiEnabled = (data as any).guestProfilesApiEnabled || [];
  if (guestProfilesApiEnabled.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${guestProfilesApiEnabled.length} Guest User Profile${guestProfilesApiEnabled.length !== 1 ? 's' : ''} With "API Enabled" Permission`,
      'Guest profiles with API Enabled allow unauthenticated access to Salesforce REST and SOAP APIs. This can be used to programmatically scrape data or probe the org without any user credentials.',
      'Remove API Enabled from all guest user profiles. Unauthenticated access to Salesforce APIs should never be permitted. Use authenticated APIs and Named Credentials for integrations that require API access.',
      { records: guestProfilesApiEnabled.map((p: any) => ({ name: p.Name })) }
    ));
  }

  // SEC-EC-3: Guest profile has write permissions on PII objects
  const guestWritePiiObjects = (data as any).guestWritePiiObjects || [];
  if (guestWritePiiObjects.length > 0) {
    const byObject: Record<string, string[]> = {};
    guestWritePiiObjects.forEach((r: any) => {
      if (!byObject[r.SobjectType]) byObject[r.SobjectType] = [];
      const perms = [r.PermissionsCreate && 'Create', r.PermissionsEdit && 'Edit', r.PermissionsDelete && 'Delete'].filter(Boolean).join('/');
      byObject[r.SobjectType].push(`${r.Parent?.Name || 'Guest Profile'} (${perms})`);
    });
    const objectList = Object.keys(byObject).join(', ');
    items.push(createDebtItem('experienceCloud', 'high',
      `Guest User Profile Has Write Access on PII Objects (${objectList})`,
      'Guest profiles with Create, Edit, or Delete on Account, Contact, or Lead allow unauthenticated visitors to modify or delete core CRM data. This is a significant data integrity and privacy risk.',
      'Remove Create, Edit, and Delete permissions on Account, Contact, and Lead from all guest profiles. If guests need to submit inquiries, use a dedicated Web-to-Lead or Web-to-Case form with proper duplicate handling instead.',
      { records: guestWritePiiObjects.map((r: any) => ({ name: r.SobjectType, detail: `${r.Parent?.Name || 'Guest Profile'} — ${[r.PermissionsCreate && 'Create', r.PermissionsEdit && 'Edit', r.PermissionsDelete && 'Delete'].filter(Boolean).join('/')}` })) }
    ));
  }

  // SEC-EC-4: Guest profile has read access on sensitive business objects
  const guestReadSensitiveObjects = (data as any).guestReadSensitiveObjects || [];
  if (guestReadSensitiveObjects.length > 0) {
    const objectList = [...new Set(guestReadSensitiveObjects.map((r: any) => r.SobjectType))].join(', ');
    items.push(createDebtItem('experienceCloud', 'high',
      `Guest User Profile Has Read Access on Sensitive Objects (${objectList})`,
      'Guest profiles with Read access on Case, Opportunity, Contract, or Order expose sensitive business and customer data to unauthenticated visitors. Without proper sharing rules, this may allow access to all records on those objects.',
      'Review and remove Read permissions on Case, Opportunity, Contract, and Order from guest profiles. If the site legitimately needs to surface some of this data (e.g. a support portal showing cases), enforce record-level sharing with Sharing Sets and ensure OWD for these objects is Private for external users.',
      { records: guestReadSensitiveObjects.map((r: any) => ({ name: r.SobjectType, detail: r.Parent?.Name || 'Guest Profile' })) }
    ));
  }

  // SEC-EC-5: Guest profile has Run Reports or Export Report
  const guestProfilesReportAccess = (data as any).guestProfilesReportAccess || [];
  if (guestProfilesReportAccess.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${guestProfilesReportAccess.length} Guest User Profile${guestProfilesReportAccess.length !== 1 ? 's' : ''} With Report Access`,
      'Guest profiles with Run Reports or Export Report allow unauthenticated users to execute reports and export data. Reports can aggregate data across all accessible objects, making this a data exfiltration risk even when individual object permissions appear restricted.',
      'Remove PermissionsRunReports and PermissionsExportReport from all guest user profiles in Setup → Guest User Profile → System Permissions.',
      { records: guestProfilesReportAccess.map((p: any) => ({ name: p.Name, detail: [p.PermissionsRunReports && 'Run Reports', p.PermissionsExportReport && 'Export Report'].filter(Boolean).join(', ') })) }
    ));
  }

  // SEC-EC-6: Guest profile has Manage External Users
  const guestProfilesManageExtUsers = (data as any).guestProfilesManageExtUsers || [];
  if (guestProfilesManageExtUsers.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${guestProfilesManageExtUsers.length} Guest User Profile${guestProfilesManageExtUsers.length !== 1 ? 's' : ''} With "Manage External Users" Permission`,
      'Guest profiles with Manage External Users allow unauthenticated visitors to create, deactivate, or modify Experience Cloud user accounts. This can be exploited to create rogue portal accounts or take over existing ones.',
      'Remove Manage External Users from all guest profiles. This permission should only be granted to authenticated admin-level internal users.',
      { records: guestProfilesManageExtUsers.map((p: any) => ({ name: p.Name })) }
    ));
  }

  // SEC-EC-7: Active sites with OptionsAllowGuestSupportApi = true
  const guestApiSites = activeSites.filter((s: any) => s.OptionsAllowGuestSupportApi === true);
  if (guestApiSites.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${guestApiSites.length} Active Site${guestApiSites.length !== 1 ? 's' : ''} With Guest User API Access Enabled`,
      'Sites with Guest User API Access enabled allow unauthenticated REST API calls against those sites. This extends the attack surface beyond the browser UI and enables automated data scraping without credentials.',
      'Disable Guest User API Access in Setup → Sites → [Site Name] → Edit. Only enable this for specific integration use cases where the data exposure risk has been reviewed.',
      { records: guestApiSites.map((s: any) => ({ name: s.Name, detail: 'OptionsAllowGuestSupportApi = true' })) }
    ));
  }

  // SEC-EC-8: Active content deliveries with no expiry
  const contentDeliveriesNoExpiry = (data as any).contentDeliveriesNoExpiry || [];
  if (contentDeliveriesNoExpiry.length > 0) {
    items.push(createDebtItem('experienceCloud', 'high',
      `${contentDeliveriesNoExpiry.length} Public File Link${contentDeliveriesNoExpiry.length !== 1 ? 's' : ''} With No Expiry Date`,
      'Content Deliveries create public URLs for files. Links with no expiry date remain accessible permanently — anyone who discovers or is forwarded the URL can download the file indefinitely, even after the sharing intent is gone.',
      'Review all Content Deliveries in Setup → Content Deliveries. Set an expiry date on any links that should have a limited lifespan. Delete deliveries for files that should no longer be publicly accessible.',
      { records: contentDeliveriesNoExpiry.slice(0, 30).map((d: any) => ({ name: d.Name || d.ContentDocumentId, detail: 'No expiry date — permanent public access' })) }
    ));
  }

  // SEC-EC-9: CSP Trusted Sites exceeding 10 domains
  const cspTrustedSites = (data as any).cspTrustedSites || [];
  if (cspTrustedSites.length > 10) {
    items.push(createDebtItem('experienceCloud', 'medium',
      `${cspTrustedSites.length} CSP Trusted Sites Configured — Review for Data Exfiltration Risk`,
      `A large number of CSP Trusted Sites (${cspTrustedSites.length} configured) increases the attack surface for data exfiltration. CSP trusted sites whitelist external domains that JavaScript on your page can contact. Each additional domain is a potential vector for exfiltrating data if a component is compromised.`,
      'Audit all CSP Trusted Sites in Setup → CSP Trusted Sites. Remove any domains that are no longer needed. Ensure each entry has a documented business justification and owner. Prefer specific subdomain allowlisting over wildcard domains.',
      { records: cspTrustedSites.map((s: any) => ({ name: s.DeveloperName })) }
    ));
  }

  // SEC-EC-10: Portal/community user profiles with API Enabled
  const portalProfilesApiEnabled = (data as any).portalProfilesApiEnabled || [];
  if (portalProfilesApiEnabled.length > 0) {
    const byType: Record<string, number> = {};
    portalProfilesApiEnabled.forEach((p: any) => { byType[p.UserType] = (byType[p.UserType] || 0) + 1; });
    items.push(createDebtItem('experienceCloud', 'medium',
      `${portalProfilesApiEnabled.length} Portal/Community User Profile${portalProfilesApiEnabled.length !== 1 ? 's' : ''} With "API Enabled" Permission`,
      'Community and portal user profiles with API Enabled allow authenticated external users to access Salesforce APIs directly — not just through the Experience Cloud UI. This can be used to bypass UI-level controls and extract or modify data programmatically.',
      'Review whether portal and community users require direct API access. If not, remove API Enabled from all community/partner profiles. If API access is needed for a specific integration, use a dedicated integration user instead.',
      { records: portalProfilesApiEnabled.map((p: any) => ({ name: p.Name, detail: `UserType: ${p.UserType}` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Experience Cloud', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessConnectedAppSecurity(data: ConnectedAppSecurityData): CategoryScore {
  const items: DebtItem[] = [];

  const apps = data.connectedApps || [];
  const tokens = data.oauthTokens || [];

  // 1. Apps without session timeout set
  const noTimeout = apps.filter((a: any) => !a.MobileSessionTimeout || a.MobileSessionTimeout === 'None');
  if (noTimeout.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'high',
      `${noTimeout.length} Connected Apps Without Session Timeout`,
      'Connected apps with no session timeout allow OAuth tokens to remain valid indefinitely, increasing exposure if a token is compromised.',
      'Set a session timeout on all connected apps in Setup → App Manager → Manage → Edit Policies.',
      { records: noTimeout.map((a: any) => ({ name: a.Name })) }
    ));
  }

  // 2. Apps without descriptions (ungoverned / unauditable)
  const noDesc = apps.filter((a: any) => !a.Description || a.Description.trim() === '');
  if (noDesc.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'medium',
      `${noDesc.length} Connected Apps Without Descriptions`,
      'Undocumented connected apps cannot be audited for purpose, owner, or data access. Shadow IT and abandoned apps are a common source of credential leaks.',
      'Add a description to every connected app including its owner, purpose, and what data it accesses.',
      { records: noDesc.map((a: any) => ({ name: a.Name })) }
    ));
  }

  // 3. Apps with high active token count (broad OAuth exposure)
  const tokensByApp: Record<string, number> = {};
  tokens.forEach((t: any) => {
    tokensByApp[t.AppName] = (tokensByApp[t.AppName] || 0) + 1;
  });
  const highVolumeApps = Object.entries(tokensByApp)
    .filter(([_, count]) => count > 20)
    .sort((a, b) => b[1] - a[1]);
  if (highVolumeApps.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'medium',
      `${highVolumeApps.length} Connected Apps with 20+ Active OAuth Tokens`,
      'Apps with many active tokens represent broad OAuth exposure. A compromised app credential could affect all those users simultaneously.',
      'Review whether each high-volume app requires access for all those users. Restrict app access via profiles or permission sets where possible.',
      { records: highVolumeApps.map(([name, count]) => ({ name, detail: `${count} active tokens` })) }
    ));
  }

  // 4. Stale OAuth tokens — apps not used in 90+ days but still holding live tokens
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const staleTokens = tokens.filter((t: any) =>
    !t.LastUsedDate || new Date(t.LastUsedDate) < ninetyDaysAgo
  );
  const staleByApp: Record<string, number> = {};
  staleTokens.forEach((t: any) => {
    staleByApp[t.AppName] = (staleByApp[t.AppName] || 0) + 1;
  });
  const staleApps = Object.entries(staleByApp).sort((a, b) => b[1] - a[1]);
  if (staleApps.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'high',
      `${staleTokens.length} Stale OAuth Tokens Not Used in 90+ Days`,
      'Live tokens for apps that haven\'t been used in 90+ days represent dormant credentials. If compromised, the breach may go unnoticed.',
      'Revoke stale OAuth tokens in Setup → Connected Apps OAuth Usage. Configure token expiry policies to auto-expire idle sessions.',
      { records: staleApps.map(([name, count]) => ({ name, detail: `${count} stale token${count > 1 ? 's' : ''}` })) }
    ));
  }

  // 5. Duplicate app names (shadow IT / abandoned clones)
  const nameCounts: Record<string, number> = {};
  apps.forEach((a: any) => {
    const key = (a.Name || '').toLowerCase().trim();
    nameCounts[key] = (nameCounts[key] || 0) + 1;
  });
  const duplicateNames = Object.entries(nameCounts).filter(([_, c]) => c > 1);
  if (duplicateNames.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'medium',
      `${duplicateNames.length} Duplicate Connected App Names Detected`,
      'Multiple connected apps with the same name suggest abandoned copies or uncontrolled provisioning.',
      'Audit duplicate apps and delete those that are no longer in use. Enforce a naming convention for new apps.',
      { records: duplicateNames.map(([name, count]) => ({ name, detail: `${count} copies` })) }
    ));
  }

  // 6. Total connected app count — governance flag
  if (apps.length > 30) {
    items.push(createDebtItem('connectedAppSecurity', 'low',
      `${apps.length} Connected Apps in Org`,
      'A high number of connected apps is difficult to govern and audit. Each app is a potential OAuth entry point.',
      'Establish a connected app governance process. Assign an owner to each app and remove any that are unused.',
      { records: apps.map((a: any) => ({ name: a.Name, detail: a.Description ? undefined : 'No description' })) }
    ));
  }

  // Active Outbound Messages — Session IDs retired February 2026
  const activeOutboundMessages = (data.activeOutboundMessages || []);
  if (activeOutboundMessages.length > 0) {
    items.push(createDebtItem(
      'connectedAppSecurity',
      'high',
      `${activeOutboundMessages.length} Active Outbound Message${activeOutboundMessages.length !== 1 ? 's' : ''} — Session ID Auth Retired Feb 2026`,
      `Session IDs in Outbound Messages were retired in February 2026 (Spring '26). ${activeOutboundMessages.length} active outbound message${activeOutboundMessages.length !== 1 ? 'es' : ''} found — any that use Session ID authentication are broken.`,
      'Migrate Outbound Message receiving endpoints to OAuth authentication. Audit each active Outbound Message in Setup → Workflow → Outbound Messages.',
      { records: activeOutboundMessages.slice(0, 50).map((m: any) => ({ name: m.Name, detail: 'Session ID auth retired Feb 2026 — verify OAuth migration complete' })) }
    ));
  }

  // CA-signed certificates with lifespan >200 days — non-compliant since March 2026
  const longLivedCerts = (data.certificates || []).filter((c: any) => {
    if (!c.ValidFrom || !c.ExpirationDate) return false;
    if (c.IsSelfSigned || c.Type === 'Self-Signed') return false;
    const validFrom = new Date(c.ValidFrom);
    const expiration = new Date(c.ExpirationDate);
    const lifespanDays = Math.round((expiration.getTime() - validFrom.getTime()) / (1000 * 60 * 60 * 24));
    return lifespanDays > 200;
  });
  if (longLivedCerts.length > 0) {
    items.push(createDebtItem(
      'connectedAppSecurity',
      'medium',
      `${longLivedCerts.length} Certificate${longLivedCerts.length !== 1 ? 's' : ''} Exceed 200-Day Maximum Lifespan`,
      `As of March 2026 (Spring '26), CA-signed certificate lifespans are capped at 200 days (reducing to 100 days March 2027, 47 days March 2029). ${longLivedCerts.length} certificate${longLivedCerts.length !== 1 ? 's' : ''} exceed this limit.`,
      'Stop certificate pinning and implement automated certificate rotation using the Certificate Metadata API. Assign the Expired Certificate Notification permission to operations staff.',
      { records: longLivedCerts.slice(0, 50).map((c: any) => {
        const lifespanDays = Math.round((new Date(c.ExpirationDate).getTime() - new Date(c.ValidFrom).getTime()) / (1000 * 60 * 60 * 24));
        return { name: c.DeveloperName || c.Id, detail: `${lifespanDays}-day lifespan — max is 200 days (March 2026), 100 days (March 2027)` };
      }) }
    ));
  }

  // CTI adapter connected apps without session timeout
  const ctiApps = (data.ctiConnectedApps || []);
  const ctiNoTimeout = ctiApps.filter((a: any) => !a.MobileSessionTimeout || a.MobileSessionTimeout === 'None');
  if (ctiNoTimeout.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'medium',
      `${ctiNoTimeout.length} CTI / Telephony Connected App${ctiNoTimeout.length !== 1 ? 's' : ''} Without Session Timeout`,
      'CTI adapter connected apps with no session timeout allow agent telephony sessions to remain authenticated indefinitely after the browser is closed. A shared workstation or unattended session creates an open channel for calls.',
      'Set a session timeout on CTI connected apps in Setup → App Manager → Manage → Edit Policies. 8-hour maximum is recommended for agent workstations.',
      { records: ctiNoTimeout.map((a: any) => ({ name: a.Name, detail: 'CTI/Telephony app — no session timeout' })) }
    ));
  }

  // Traditional Connected Apps without External Client App equivalents (Spring '26)
  const externalClientApps = (data.externalClientApps || []);
  if (apps.length > 0 && externalClientApps.length === 0) {
    items.push(createDebtItem(
      'connectedAppSecurity',
      'medium',
      `${apps.length} Traditional Connected App${apps.length !== 1 ? 's' : ''} — External Client Apps Are the Spring '26 Standard`,
      `Connected App creation is disabled by default in Spring '26; External Client Apps (ECAs) are the new standard. ${apps.length} traditional Connected App${apps.length !== 1 ? 's' : ''} found with no External Client Apps configured.`,
      'Plan migration of Connected Apps to External Client Apps (ECAs) in Setup → External Client Apps. ECAs are metadata-compliant, support modern OAuth flows, and are required for new Spring \'26+ features.',
      { records: apps.slice(0, 50).map((a: any) => ({ name: a.Name || a.MasterLabel || a.Id, detail: 'Traditional Connected App — ECA is the Spring \'26 standard' })) }
    ));
  }

  // ── OAuth tokens for inactive users ──────────────────────────────────────────
  const inactiveUserTokens = (data.oauthTokens || []).filter((t: any) => t.User?.IsActive === false);
  if (inactiveUserTokens.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'high',
      `${inactiveUserTokens.length} Active OAuth Token${inactiveUserTokens.length !== 1 ? 's' : ''} Belonging to Deactivated Users`,
      'Deactivating a Salesforce user does NOT revoke their existing OAuth tokens. Deactivated users retain valid access tokens that can be used by external systems to call the Salesforce API until the tokens expire or are manually revoked. This is a critical access control gap — a deactivated employee\'s integrations or compromised tokens remain live.',
      'Revoke all OAuth tokens belonging to inactive users immediately. In Setup → Connected Apps → Manage, use "Revoke All" or revoke tokens per user. Establish a deprovisioning process that includes OAuth token revocation as a step when deactivating users.',
      { records: inactiveUserTokens.slice(0, 50).map((t: any) => ({ name: t.AppName || 'Unknown App', detail: `User: ${t.User?.Username || t.UserId} — deactivated, token still live` })) }
    ));
  }

  // ── Connected Apps bypassing IP login restrictions ────────────────────────────
  const ipRelaxedApps = (data.connectedApps || []).filter((a: any) => a.IpRelaxation === 'RelaxedForThisApp');
  if (ipRelaxedApps.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'medium',
      `${ipRelaxedApps.length} Connected App${ipRelaxedApps.length !== 1 ? 's' : ''} Bypass IP Login Restrictions`,
      'Connected Apps with IpRelaxation set to "Relax IP Restrictions" skip the org\'s IP allowlist checks for OAuth sessions. Even if the org enforces IP restrictions for standard login, these apps allow API access from any IP address. This widens the attack surface significantly, particularly for integrations that use long-lived refresh tokens.',
      'Review each Connected App set to RelaxedForThisApp. Change IpRelaxation to "Enforce IP Restrictions" where feasible. For integrations that require broad IP access, compensate with shorter token lifetimes and IP-restricted Named Credentials.',
      { records: ipRelaxedApps.slice(0, 20).map((a: any) => ({ name: a.Name, detail: 'IpRelaxation = RelaxedForThisApp — IP allowlist bypassed' })) }
    ));
  }

  // ── Expiring certificates (within 90 days) ────────────────────────────────────
  const certificates = data.certificates || [];
  const now = new Date();
  const ninetyDaysFromNow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
  const expiringCerts = certificates.filter((c: any) => {
    if (!c.ExpirationDate) return false;
    const expiry = new Date(c.ExpirationDate);
    return expiry > now && expiry <= ninetyDaysFromNow;
  });
  if (expiringCerts.length > 0) {
    items.push(createDebtItem('connectedAppSecurity', 'high',
      `${expiringCerts.length} Salesforce Certificate${expiringCerts.length !== 1 ? 's' : ''} Expiring Within 90 Days`,
      `${expiringCerts.length} Salesforce certificate${expiringCerts.length !== 1 ? 's expire' : ' expires'} within the next 90 days. Certificates are used by Connected Apps for JWT Bearer Flow authentication, SAML SSO, and mutual TLS callouts. An expired certificate causes authentication failures, breaking integrations and potentially blocking user login for SSO-dependent users.`,
      'Renew or replace expiring certificates before they expire. Update any Connected Apps, Named Credentials, or Auth Providers that reference the old certificate. Test authentication flows after rotation in a sandbox before applying to production.',
      { records: expiringCerts.slice(0, 20).map((c: any) => ({ name: c.DeveloperName || c.Name, detail: `Expires: ${new Date(c.ExpirationDate).toLocaleDateString()} (${Math.ceil((new Date(c.ExpirationDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))} days)` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'Connected App Security', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

// ── OAuth Compliance (March 2027 Enforcement) ─────────────────────────────────
export function assessOAuthCompliance(data: ConnectedAppSecurityData): CategoryScore {
  const items: DebtItem[] = [];

  const managedApps: { name: string; namespace: string }[] = (data as any).managedApps || [];
  const noPkceApps: { name: string }[] = (data as any).noPkceApps || [];
  const authCodeNoPkceApps: { name: string }[] = (data as any).authCodeNoPkceApps || [];
  const noRtrApps: { name: string }[] = (data as any).noRtrApps || [];
  const noDpopApps: { name: string }[] = (data as any).noDpopApps || [];
  const failingAllApps: { name: string }[] = (data as any).failingAllApps || [];
  const openNoRtrApps: { name: string }[] = (data as any).openNoRtrApps || [];
  const relaxedNoRtrApps: { name: string }[] = (data as any).relaxedNoRtrApps || [];
  const longRefreshTokenApps: { name: string }[] = (data as any).longRefreshTokenApps || [];
  const metadataRetrieved: number = (data as any).metadataRetrieved ?? -1;
  const orgOwnedAppCount: number = (data as any).orgOwnedAppCount || 0;
  const nonCompliantCount: number = (data as any).nonCompliantCount || 0;
  const ecaList: any[] = data.externalClientApps || [];

  // Check 1: Managed apps present (< 10)
  if (managedApps.length > 0 && managedApps.length < 10) {
    items.push(createDebtItem('oauthCompliance', 'medium',
      `${managedApps.length} Managed Package Connected App${managedApps.length !== 1 ? 's' : ''} — Contact ISV${managedApps.length !== 1 ? 's' : ''} for March 2027 Compliance Confirmation`,
      'Starting March 30, 2027, Salesforce blocks installation of non-compliant Connected Apps. Subscriber orgs cannot change the OAuth settings of managed package apps — compliance depends entirely on the ISV updating their app to enforce PKCE, Refresh Token Rotation, and DPoP before the deadline. (~80% accuracy via NamespacePrefix)',
      'Identify the owner of each managed package and open a support ticket or account request asking for a written compliance statement. If an ISV cannot confirm compliance by March 2027, plan for the app to be blocked from future installs.',
      { records: managedApps.map(a => ({ name: a.name, detail: `Namespace: ${a.namespace}` })) }
    ));
  }

  // Check 2: Managed apps high volume (10+)
  if (managedApps.length >= 10) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${managedApps.length} Managed Package Connected Apps — High Remediation Coordination Burden Before March 2027`,
      '10 or more managed package Connected Apps means coordinating compliance across multiple ISVs simultaneously. Each requires a separate outreach, confirmation process, and contingency plan if they miss the deadline. (~82% accuracy)',
      'Prioritise ISV outreach by business criticality. Build a tracker listing each app, its ISV, and their confirmed compliance status. Have contingency plans ready for apps whose ISVs do not confirm compliance in time.',
      { records: managedApps.map(a => ({ name: a.name, detail: `Namespace: ${a.namespace}` })) }
    ));
  }

  // Check 3: No PKCE on org-owned apps
  if (noPkceApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${noPkceApps.length} Org-Owned Connected App${noPkceApps.length !== 1 ? 's' : ''} Not Requiring PKCE`,
      'PKCE (Proof Key for Code Exchange) prevents authorization code interception attacks. Without it, an attacker who intercepts the OAuth authorization code during the redirect flow can exchange it for an access token. All Connected Apps using the authorization code flow must enforce PKCE by March 30, 2027. (~90% accuracy via Metadata API oauthConfig.requireProofKeyForCodeExchange)',
      'Enable PKCE on each app in Setup → App Manager → select app → Edit → OAuth Settings → enable "Require Proof Key for Code Exchange." Any client consuming this app must be updated to send a code_verifier and code_challenge.',
      { records: noPkceApps.map(a => ({ name: a.name, detail: 'PKCE not enforced — required by March 30, 2027' })) }
    ));
  }

  // Check 4: Auth code flow without PKCE (critical)
  if (authCodeNoPkceApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'critical',
      `${authCodeNoPkceApps.length} Connected App${authCodeNoPkceApps.length !== 1 ? 's' : ''} Using Authorization Code Flow Without PKCE — Highest Risk Configuration`,
      'These apps explicitly use the Authorization Code flow but do not enforce PKCE. This is the exact attack vector PKCE was designed to prevent — interception of the authorization code mid-redirect gives an attacker a fully valid OAuth token. This is the configuration Salesforce\'s March 2027 enforcement will block first. (~88% accuracy — requires confirmed auth code flow in selectedFlows)',
      'Enable PKCE immediately on these apps. Do not wait for the enforcement deadline — this is an active code-interception risk. Update all consuming clients to include code_verifier/code_challenge in their OAuth flows.',
      { records: authCodeNoPkceApps.map(a => ({ name: a.name, detail: 'Authorization Code flow + no PKCE — active interception risk' })) }
    ));
  }

  // Check 5: No RTR
  if (noRtrApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${noRtrApps.length} Org-Owned Connected App${noRtrApps.length !== 1 ? 's' : ''} Without Refresh Token Rotation`,
      'Refresh Token Rotation (RTR) issues a new refresh token every time an access token is refreshed, invalidating the previous one. Without RTR, a stolen refresh token remains valid indefinitely. Any exfiltrated token gives an attacker a permanent access foothold that survives password resets. Required by March 30, 2027. (~82% accuracy via Metadata API refreshTokenRotation field)',
      'Enable Refresh Token Rotation in each app\'s OAuth policy settings. Update consuming client applications to store the new refresh token returned with each access token response — clients that ignore the rotated token will break.',
      { records: noRtrApps.map(a => ({ name: a.name, detail: 'No Refresh Token Rotation — stolen tokens remain valid indefinitely' })) }
    ));
  }

  // Check 6: No DPoP
  if (noDpopApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${noDpopApps.length} Org-Owned Connected App${noDpopApps.length !== 1 ? 's' : ''} Without DPoP Token Binding`,
      'DPoP (Demonstration of Proof-of-Possession) cryptographically binds tokens to the specific client holding the private key. Without DPoP, any stolen token can be replayed from a different machine. DPoP makes stolen tokens useless to an attacker who doesn\'t also have the private key. Required by March 30, 2027. (~72% accuracy — DPoP is the newest of the three controls; field name dpopEnabled in oauthConfig)',
      'Enable DPoP on each Connected App. Consuming clients must implement DPoP token binding — they generate a key pair, sign a DPoP proof JWT, and include it in every token request and API call. Libraries are available for most languages.',
      { records: noDpopApps.map(a => ({ name: a.name, detail: 'DPoP not enforced — stolen tokens replayable from any machine' })) }
    ));
  }

  // Check 7: Failing all three controls (critical)
  if (failingAllApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'critical',
      `${failingAllApps.length} Connected App${failingAllApps.length !== 1 ? 's' : ''} Fail All Three March 2027 Controls — PKCE, RTR, and DPoP Not Configured`,
      'These apps have none of the three required OAuth security controls in place: no PKCE, no Refresh Token Rotation, and no DPoP. After March 30, 2027, these apps will be blocked from installation and may face runtime enforcement. (~78% accuracy — bounded by DPoP field confidence)',
      'Treat these as the highest remediation priority. All three controls must be enabled and consuming clients must be updated before the deadline. These apps represent the broadest token security risk in the org.',
      { records: failingAllApps.map(a => ({ name: a.name, detail: 'No PKCE, no RTR, no DPoP — all three March 2027 controls missing' })) }
    ));
  }

  // Check 8: Open to all users without RTR
  if (openNoRtrApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${openNoRtrApps.length} Connected App${openNoRtrApps.length !== 1 ? 's' : ''} Open to All Users Without Refresh Token Rotation`,
      'These apps are not restricted to admin-approved users, meaning any user in the org can generate a refresh token. Without RTR, every one of those tokens is a permanent, non-expiring credential. A single phishing attack or token exfiltration event affects all holders. (~83% accuracy — cross-references OptionsAllowAdminApprovedUsersOnly from Tooling API with RTR from Metadata API)',
      'Either restrict each app to admin-approved users only, or enable Refresh Token Rotation immediately. Broad token issuance without rotation is the highest-volume token theft surface in the org.',
      { records: openNoRtrApps.map(a => ({ name: a.name, detail: 'Open to all users + no RTR — maximum token issuance surface' })) }
    ));
  }

  // Check 9: Long-lived refresh tokens
  if (longRefreshTokenApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'medium',
      `${longRefreshTokenApps.length} Connected App${longRefreshTokenApps.length !== 1 ? 's' : ''} With Infinite or Long-Lived Refresh Token Lifetime`,
      'Refresh tokens with no expiry (or lifetimes exceeding 24 hours) remain valid indefinitely once issued. Without RTR, a token stolen now is still valid years later. Even with RTR, a long initial lifetime extends the window between theft and detection. (~80% accuracy via Metadata API refreshTokenTimeout field — 0 or null = infinite)',
      'Set a refresh token timeout appropriate to the app\'s use case. For integrations: use short-lived access tokens with server-to-server flows instead of refresh tokens. For user-facing apps: 24 hours is a reasonable maximum. Enable RTR alongside any timeout setting.',
      { records: longRefreshTokenApps.map(a => ({ name: a.name, detail: 'Infinite or >24h refresh token lifetime' })) }
    ));
  }

  // Check 10: ECAs present — compliance unverified
  if (ecaList.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'medium',
      `${ecaList.length} External Client App${ecaList.length !== 1 ? 's' : ''} Detected — March 2027 OAuth Compliance Status Unverified`,
      'External Client Apps (ECAs) are the Spring 2026 successor to traditional Connected Apps and are also subject to the March 2027 enforcement. This assessment verified PKCE/RTR/DPoP on traditional Connected Apps but did not perform a full metadata read on ECAs. Each ECA must be individually confirmed as compliant. (~85% accuracy — count is reliable; compliance status requires separate ECA metadata review)',
      'Review each External Client App in Setup → External Client Apps. Confirm PKCE, RTR, and DPoP are enforced on every ECA. The same controls required for Connected Apps apply.',
      { records: ecaList.map((a: any) => ({ name: a.DeveloperName || a.MasterLabel || a.name, detail: 'ECA — March 2027 compliance not verified by this assessment' })) }
    ));
  }

  // Check 11: ECAs present + org has apps without PKCE (proxy)
  if (ecaList.length > 0 && noPkceApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'medium',
      'External Client Apps Present in Org That Does Not Fully Enforce PKCE — Likely Non-Compliant',
      'This org has External Client Apps and also has traditional Connected Apps that do not enforce PKCE. If the same OAuth posture applies to ECAs, they are likely non-compliant with the March 2027 requirements. This is a proxy finding — ECA metadata was not directly read. (~78% accuracy)',
      'Audit each ECA directly in Setup → External Client Apps. Confirm PKCE is explicitly enabled on each one. Do not assume ECAs inherit a stricter posture than the traditional Connected Apps in this org.',
      { records: ecaList.map((a: any) => ({ name: a.DeveloperName || a.MasterLabel || a.name, detail: 'Proxy: org-level PKCE posture suggests likely non-compliant ECA' })) }
    ));
  }

  // Check 12: Relaxed IP + no RTR (compounded risk)
  if (relaxedNoRtrApps.length > 0) {
    items.push(createDebtItem('oauthCompliance', 'high',
      `${relaxedNoRtrApps.length} Connected App${relaxedNoRtrApps.length !== 1 ? 's' : ''} With Relaxed IP Restrictions and No Refresh Token Rotation — Compounded Token Risk`,
      'These apps bypass the org\'s IP login restrictions AND have no refresh token rotation. An attacker with a stolen refresh token can call from any IP address and generate new access tokens indefinitely without the IP allowlist providing any defence. (~88% accuracy — IpRelaxation is a direct Tooling API field; RTR from Metadata API)',
      'Either enforce IP restrictions, or enable RTR, or both. These apps represent the most accessible token misuse path: stolen token + no IP constraint + no rotation = unlimited access from anywhere.',
      { records: relaxedNoRtrApps.map(a => ({ name: a.name, detail: 'Relaxed IP + no RTR — stolen token usable from any IP indefinitely' })) }
    ));
  }

  // Check 13: Summary count of non-compliant apps
  if (nonCompliantCount > 0) {
    const s = nonCompliantCount !== 1 ? 's' : '';
    items.push(createDebtItem('oauthCompliance', 'high',
      `${nonCompliantCount} Connected App${s} and External App${s} Require Remediation Before March 30, 2027`,
      'Salesforce will block installation of non-compliant Connected Apps and ECAs starting March 30, 2027. This count includes org-owned apps missing at least one control (PKCE, RTR, or DPoP) plus all managed package apps (compliance depends on ISVs) plus all External Client Apps. (~75% accuracy — bounded by DPoP field confidence and ECA metadata not being read)',
      'Treat this as a hard deadline. Prioritise org-owned apps with all three controls missing, then auth-code-flow apps without PKCE, then all others. Build an ISV outreach tracker for managed package apps. Begin testing OAuth control changes in a sandbox immediately.',
      { records: [] }
    ));
  }

  // Check 14: Metadata API unavailable — compliance unknown
  if (metadataRetrieved === 0 && orgOwnedAppCount > 0) {
    items.push(createDebtItem('oauthCompliance', 'medium',
      'PKCE, RTR, and DPoP Compliance Could Not Be Assessed — Metadata API Unavailable',
      'The assessment could not retrieve ConnectedApp metadata for this org. PKCE, Refresh Token Rotation, and DPoP compliance status are unknown. This typically occurs when the authenticated user lacks Modify Metadata or Customize Application permission, or when the org\'s Connected Apps are exclusively managed-package-owned. (~95% accuracy as a fallback indicator)',
      'Run the assessment as a System Administrator user with full metadata access. Alternatively, manually export ConnectedApp metadata using the Salesforce CLI (sf project retrieve start --metadata ConnectedApp) and review oauthConfig fields for each app.',
      { records: [] }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return { category: 'OAuth Compliance', score: Math.max(0, maxScore - deductions), maxScore, percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100), items };
}

export function assessLwc(data: LwcData): CategoryScore {
  const items: DebtItem[] = [];
  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

  const lwcBundles: any[] = data.lwcBundles || [];
  const auraBundles: any[] = data.auraBundles || [];
  const auraDefinitions: any[] = data.auraDefinitions || [];
  const flexiPages: any[] = data.flexiPages || [];
  const lwcResources: any[] = data.lwcResources || [];
  const jsResources: any[] = data.jsResources || [];
  const htmlResources: any[] = data.htmlResources || [];
  const cssResources: any[] = data.cssResources || [];

  // Brace-counting body extractor — handles no-arg lifecycle methods (connectedCallback, disconnectedCallback)
  const extractMethodBody = (src: string, method: string): string | null => {
    const methodRe = new RegExp(method + '\\s*\\(\\s*\\)\\s*\\{');
    const m = methodRe.exec(src);
    if (!m) return null;
    const start = m.index + m[0].length - 1;
    let depth = 0;
    for (let i = start; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start + 1, i); }
    }
    return null;
  };

  // 1. LWC bundles missing descriptions
  const lwcNoDesc = lwcBundles.filter((b: any) => !b.Description || b.Description.trim() === '');
  if (lwcNoDesc.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${lwcNoDesc.length} LWC Bundle${lwcNoDesc.length !== 1 ? 's' : ''} Without Descriptions`,
      'Undocumented LWC components make it hard for teams to understand component purpose, inputs, and intended use.',
      'Add a description to each LWC bundle in the component\'s metadata. Document the component\'s purpose, exposed properties, and events.',
      { records: lwcNoDesc.slice(0, 50).map((b: any) => ({ name: b.DeveloperName, detail: `API v${b.ApiVersion}` })) }
    ));
  }

  // 2. LWC on outdated API versions (<v57)
  const lwcOutdated = lwcBundles.filter((b: any) => b.ApiVersion && b.ApiVersion < 57 && b.ApiVersion > 30);
  if (lwcOutdated.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${lwcOutdated.length} LWC Bundle${lwcOutdated.length !== 1 ? 's' : ''} on Outdated API Versions (< v57)`,
      'LWC components on API versions below v57 miss important platform updates, security patches, and new Wire adapters introduced in recent releases.',
      'Update LWC bundles to the current API version (v62+). Test incrementally and verify no deprecated features are in use.',
      { records: lwcOutdated.slice(0, 50).map((b: any) => ({ name: b.DeveloperName, detail: `API v${b.ApiVersion}` })) }
    ));
  }

  // 3. LWC on retired API versions (≤v30) — same retirement as Apex
  const lwcRetired = lwcBundles.filter((b: any) => b.ApiVersion && b.ApiVersion <= 30);
  if (lwcRetired.length > 0) {
    items.push(createDebtItem(
      'lwc', 'critical',
      `${lwcRetired.length} LWC Bundle${lwcRetired.length !== 1 ? 's' : ''} on Retired API Versions (≤ v30)`,
      `API versions 21–30 were retired in Summer '25. LWC bundles on these versions are non-functional.`,
      'Immediately update all LWC bundles on API v30 or below to a supported version (minimum v31, recommended v62+).',
      { records: lwcRetired.slice(0, 50).map((b: any) => ({ name: b.DeveloperName, detail: `API v${b.ApiVersion} — retired Summer '25` })) }
    ));
  }

  // 4. Aura component count vs LWC — migration debt
  if (auraBundles.length > 0 && lwcBundles.length > 0) {
    const auraRatio = auraBundles.length / (auraBundles.length + lwcBundles.length);
    if (auraRatio > 0.4) {
      items.push(createDebtItem(
        'lwc', 'medium',
        `${auraBundles.length} Aura Components vs ${lwcBundles.length} LWC Bundles — Migration Debt`,
        `Aura (Lightning Component Framework) is legacy. ${Math.round(auraRatio * 100)}% of front-end components are still Aura. LWC is Salesforce's strategic direction with better performance, tooling, and support.`,
        'Prioritize migrating Aura components to LWC. Start with high-traffic components in service console and Experience Cloud. Use the LWC migration guide and lwc-recipes as reference.',
        { aura: auraBundles.length, lwc: lwcBundles.length, auraPercent: Math.round(auraRatio * 100) }
      ));
    }
  } else if (auraBundles.length > 10 && lwcBundles.length === 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${auraBundles.length} Aura Components — No LWC Migration Started`,
      'No LWC components found. The org is entirely on the legacy Aura framework.',
      'Begin LWC adoption. Migrate new development to LWC and plan a phased migration of existing Aura components.',
      { aura: auraBundles.length }
    ));
  }

  // 5. Aura RENDERER definitions — high complexity flag
  const auraRenderers = auraDefinitions.filter((d: any) => d.DefType === 'RENDERER');
  if (auraRenderers.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${auraRenderers.length} Aura Component${auraRenderers.length !== 1 ? 's' : ''} with Custom RENDERER`,
      'Aura RENDERER overrides manipulate the DOM directly, bypassing the framework lifecycle. These are high-complexity, high-risk, and have no equivalent migration path to LWC.',
      'Audit each Aura RENDERER. Refactor to use LWC reactive data binding and event-driven patterns. These are the hardest Aura components to migrate.',
      { records: auraRenderers.slice(0, 30).map((d: any) => ({ name: d.AuraDefinitionBundle?.DeveloperName || d.AuraDefinitionBundleId, detail: 'RENDERER — direct DOM manipulation' })) }
    ));
  }

  // 6. Aura EVENT definitions — cross-component coupling
  const auraEvents = auraDefinitions.filter((d: any) => d.DefType === 'EVENT');
  if (auraEvents.length > 5) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${auraEvents.length} Aura Application/Component Events Defined`,
      'Aura events create tight coupling between components and have no direct equivalent in LWC. High event counts indicate architectural patterns that must be redesigned during migration.',
      'Document all Aura events and their consumers before migrating. Replace with LWC CustomEvents and Lightning Message Service for cross-component communication.',
      { count: auraEvents.length }
    ));
  }

  // 7. LWC bundles with no test files
  const bundleIdsWithTest = new Set(
    lwcResources
      .filter((r: any) => r.FilePath && r.FilePath.endsWith('.test.js'))
      .map((r: any) => r.LightningComponentBundleId)
  );
  const lwcNoTest = lwcBundles.filter((b: any) => !bundleIdsWithTest.has(b.Id));
  if (lwcNoTest.length > 0) {
    const noTestPct = Math.round((lwcNoTest.length / lwcBundles.length) * 100);
    items.push(createDebtItem(
      'lwc', 'medium',
      `${lwcNoTest.length} LWC Bundle${lwcNoTest.length !== 1 ? 's' : ''} Without Jest Test Files (${noTestPct}%)`,
      'LWC components without Jest test files have no automated testing. UI regressions go undetected until they reach production.',
      'Add a __tests__ directory with at least one Jest spec per LWC bundle. Use @salesforce/sfdx-lwc-jest for component testing. Aim for >80% LWC test coverage.',
      { records: lwcNoTest.slice(0, 50).map((b: any) => ({ name: b.DeveloperName, detail: 'No .test.js file found' })) }
    ));
  }

  // 8. Stale LWC/Aura — not modified in 2+ years
  const staleLwc = lwcBundles.filter((b: any) => b.LastModifiedDate && new Date(b.LastModifiedDate) < twoYearsAgo);
  const staleAura = auraBundles.filter((b: any) => b.LastModifiedDate && new Date(b.LastModifiedDate) < twoYearsAgo);
  const totalStale = staleLwc.length + staleAura.length;
  if (totalStale > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${totalStale} Components Not Modified in 2+ Years`,
      `${staleLwc.length} LWC and ${staleAura.length} Aura components have not been updated in over 2 years. These may be abandoned, on old API versions, or contain deprecated patterns.`,
      'Audit stale components. Delete unused ones, update API versions on active ones, and flag as migration candidates.',
      { records: [...staleLwc, ...staleAura].slice(0, 50).map((b: any) => ({ name: b.DeveloperName, detail: `Last modified: ${new Date(b.LastModifiedDate).toLocaleDateString()}` })) }
    ));
  }

  // 9. Modified managed package components (installedEditable)
  const modifiedManaged = lwcBundles.filter((b: any) => b.ManageableState === 'installedEditable');
  if (modifiedManaged.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${modifiedManaged.length} Managed Package LWC Component${modifiedManaged.length !== 1 ? 's' : ''} Modified`,
      'LWC components from managed packages that have been locally modified will be overwritten on the next package upgrade, losing the changes silently.',
      'Document why each managed component was modified. Where possible, use extension points or override patterns instead of direct modification. Plan to re-apply changes after each package upgrade.',
      { records: modifiedManaged.slice(0, 30).map((b: any) => ({ name: b.DeveloperName, detail: 'Managed package component — local modifications will be overwritten on upgrade' })) }
    ));
  }

  // ── Source-level ESLint-rule checks (via LightningComponentResource.Source) ──

  // Helper: aggregate affected bundle names from source matches
  function sourceScan(
    pattern: RegExp,
    counterPattern?: RegExp
  ): { bundleId: string; name: string }[] {
    const hits: { bundleId: string; name: string }[] = [];
    const bundleMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!pattern.test(src)) continue;
      // For leaky-listener check: skip if counter-pattern also present
      if (counterPattern && counterPattern.test(src)) continue;
      const name = bundleMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!hits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        hits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
    return hits;
  }

  // 11. no-debugger — debugger statement in production code
  const debuggerHits = sourceScan(/\bdebugger\b/);
  if (debuggerHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'critical',
      `${debuggerHits.length} LWC Component${debuggerHits.length !== 1 ? 's' : ''} Contain debugger Statements`,
      'debugger statements halt execution in developer tools and must never ship to production. They indicate code that was not properly cleaned up before deployment.',
      'Remove all debugger statements. Use console.log or a structured logging approach for diagnostics. Add a lint pre-commit hook to catch these automatically.',
      { records: debuggerHits.slice(0, 50).map(h => ({ name: h.name, detail: 'debugger statement found — no-debugger violation' })) }
    ));
  }

  // 12. @lwc/lwc/no-inner-html — .innerHTML assignment (XSS risk)
  const innerHtmlHits = sourceScan(/\.innerHTML\s*=/);
  if (innerHtmlHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${innerHtmlHits.length} LWC Component${innerHtmlHits.length !== 1 ? 's' : ''} Use .innerHTML (XSS Risk)`,
      'Setting .innerHTML directly bypasses LWC\'s template engine and introduces Cross-Site Scripting (XSS) vulnerabilities. This violates the @lwc/lwc/no-inner-html ESLint rule.',
      'Replace .innerHTML assignments with LWC template directives (lwc:if, for:each, etc.) or sanitized rendering. Use DOMPurify only as a last resort for third-party HTML.',
      { records: innerHtmlHits.slice(0, 50).map(h => ({ name: h.name, detail: '.innerHTML assignment — XSS risk, no-inner-html violation' })) }
    ));
  }

  // 13. @lwc/lwc/no-document-query — document.querySelector / getElementById etc.
  const docQueryHits = sourceScan(/document\.(querySelector|querySelectorAll|getElementById|getElementsBy)/);
  if (docQueryHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${docQueryHits.length} LWC Component${docQueryHits.length !== 1 ? 's' : ''} Query the Document Directly`,
      'Using document.querySelector or document.getElementById in LWC bypasses Shadow DOM encapsulation and breaks in SSR (Server-Side Rendering). This violates the @lwc/lwc/no-document-query ESLint rule.',
      'Replace document.querySelector with this.template.querySelector to scope queries within the component\'s shadow root.',
      { records: docQueryHits.slice(0, 50).map(h => ({ name: h.name, detail: 'document.querySelector/getElementById — no-document-query violation' })) }
    ));
  }

  // 14. @lwc/lwc/no-leaky-event-listeners — document/window addEventListener without removeEventListener
  // this.template.addEventListener is excluded: template-scoped listeners are automatically cleaned up
  // when the component is disconnected, so they don't cause memory leaks.
  const addListenerHits = sourceScan(/(?:document|window)\.addEventListener\s*\(/, /(?:document|window)\.removeEventListener\s*\(/);
  if (addListenerHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${addListenerHits.length} LWC Component${addListenerHits.length !== 1 ? 's' : ''} Add document/window Event Listeners Without Removing Them`,
      'Event listeners added to document or window without a corresponding removeEventListener cause memory leaks — these listeners persist after the component is removed from the DOM. This violates @lwc/lwc/no-leaky-event-listeners.',
      'Remove document and window event listeners in the disconnectedCallback lifecycle hook. Use this.template.addEventListener for component-scoped events instead — those are cleaned up automatically.',
      { records: addListenerHits.slice(0, 50).map(h => ({ name: h.name, detail: 'document/window addEventListener without removeEventListener — memory leak risk' })) }
    ));
  }

  // 15. @lwc/lwc/no-async-operation — setTimeout / setInterval / requestAnimationFrame
  const asyncOpHits = sourceScan(/\b(setTimeout|setInterval|requestAnimationFrame)\s*\(/);
  if (asyncOpHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${asyncOpHits.length} LWC Component${asyncOpHits.length !== 1 ? 's' : ''} Use Async Timer Operations`,
      'setTimeout, setInterval, and requestAnimationFrame in LWC components can cause memory leaks if not cleared in disconnectedCallback, and break in SSR environments. This violates @lwc/lwc/no-async-operation.',
      'Clear all timers in disconnectedCallback. Use LWC reactive properties and wire adapters instead of polling timers where possible.',
      { records: asyncOpHits.slice(0, 50).map(h => ({ name: h.name, detail: 'setTimeout/setInterval/requestAnimationFrame — no-async-operation violation' })) }
    ));
  }


  // 17. @lwc/lwc/no-restricted-browser-globals-during-ssr — window/navigator/location
  const ssrGlobalHits = sourceScan(/\b(window\.|navigator\.|location\.(?!href\s*=))/);
  if (ssrGlobalHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${ssrGlobalHits.length} LWC Component${ssrGlobalHits.length !== 1 ? 's' : ''} Reference Browser Globals (SSR Incompatible)`,
      'Accessing window, navigator, or location directly breaks LWC Server-Side Rendering (SSR) because these globals are not available in a Node.js environment. This violates @lwc/lwc/no-restricted-browser-globals-during-ssr.',
      'Guard browser global usage with a check: if (typeof window !== "undefined"). For navigation, use NavigationMixin. For user agent detection, use wire adapters or server-side properties.',
      { records: ssrGlobalHits.slice(0, 50).map(h => ({ name: h.name, detail: 'window/navigator/location — SSR incompatible, no-restricted-browser-globals-during-ssr violation' })) }
    ));
  }


  // 20. @lwc/lwc/no-node-env-in-ssr — process.env.NODE_ENV
  const nodeEnvHits = sourceScan(/process\.env\.NODE_ENV/);
  if (nodeEnvHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${nodeEnvHits.length} LWC Component${nodeEnvHits.length !== 1 ? 's' : ''} Reference process.env.NODE_ENV`,
      'process.env.NODE_ENV is a Node.js construct not available in browser LWC contexts. While it is replaced at build time in some bundlers, relying on it in LWC source is fragile and violates @lwc/lwc/no-node-env-in-ssr.',
      'Remove process.env.NODE_ENV checks from LWC source. Use Salesforce-native mechanisms like Custom Labels or Custom Metadata Types for environment-specific configuration.',
      { records: nodeEnvHits.slice(0, 50).map(h => ({ name: h.name, detail: 'process.env.NODE_ENV — no-node-env-in-ssr violation' })) }
    ));
  }

  // 21. no-duplicate-imports — same module imported multiple times
  const dupImportHits: { bundleId: string; name: string }[] = [];
  const bundleMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
  for (const r of jsResources) {
    const src: string = r.Source || '';
    const importMatches = src.match(/from\s+['"]([^'"]+)['"]/g) || [];
    const modules = importMatches.map(m => m.replace(/from\s+['"]/, '').replace(/['"]$/, '').trim());
    const seen = new Set<string>();
    const hasDup = modules.some(m => { if (seen.has(m)) return true; seen.add(m); return false; });
    if (hasDup) {
      const name = bundleMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!dupImportHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        dupImportHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (dupImportHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${dupImportHits.length} LWC Component${dupImportHits.length !== 1 ? 's' : ''} Have Duplicate Import Statements`,
      'Duplicate import statements from the same module add unnecessary overhead and indicate copy-paste errors. This violates the no-duplicate-imports ESLint rule.',
      'Consolidate all imports from the same module into a single import statement.',
      { records: dupImportHits.slice(0, 50).map(h => ({ name: h.name, detail: 'duplicate import from same module — no-duplicate-imports violation' })) }
    ));
  }

  // ── Additional JS source checks ──────────────────────────────────────────────

  // 22. eval() usage — security + performance
  const evalHits = sourceScan(/\beval\s*\(/);
  if (evalHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'critical',
      `${evalHits.length} LWC Component${evalHits.length !== 1 ? 's' : ''} Use eval()`,
      'eval() executes arbitrary strings as code, introducing critical security vulnerabilities (XSS, code injection) and severely degrading JavaScript engine optimization. It is never acceptable in LWC.',
      'Remove all eval() calls. Replace dynamic code execution with data-driven logic, JSON.parse for data, or explicit function maps.',
      { records: evalHits.slice(0, 50).map(h => ({ name: h.name, detail: 'eval() usage — security vulnerability and performance anti-pattern' })) }
    ));
  }

  // 23. console.log/warn/info in production — performance + data exposure
  const consoleHits = sourceScan(/\bconsole\.(log|warn|info|error|debug)\s*\(/);
  if (consoleHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${consoleHits.length} LWC Component${consoleHits.length !== 1 ? 's' : ''} Contain console Statements`,
      'console.log/warn/info statements left in production code expose internal data to browser developer tools, add processing overhead, and indicate code not cleaned up before deployment.',
      'Remove all console statements before deployment. Use a logging service or build-time stripping (e.g. Babel plugin) to prevent them reaching production.',
      { records: consoleHits.slice(0, 50).map(h => ({ name: h.name, detail: 'console statement in production code — data exposure and performance risk' })) }
    ));
  }

  // 24. Deprecated @track decorator — removed as required in Spring '20
  const trackHits = sourceScan(/@track\b/);
  if (trackHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${trackHits.length} LWC Component${trackHits.length !== 1 ? 's' : ''} Use Deprecated @track Decorator`,
      '@track was deprecated in Spring \'20. All LWC properties are now reactive by default — @track is redundant and signals the component has not been updated since early LWC adoption.',
      'Remove @track decorators and the corresponding import from lwc. All object/array property mutations are now tracked automatically.',
      { records: trackHits.slice(0, 50).map(h => ({ name: h.name, detail: '@track decorator — deprecated since Spring \'20, now redundant' })) }
    ));
  }

  // 25. JSON.parse(JSON.stringify(...)) deep clone anti-pattern
  const jsonCloneHits = sourceScan(/JSON\.parse\s*\(\s*JSON\.stringify\s*\(/);
  if (jsonCloneHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${jsonCloneHits.length} LWC Component${jsonCloneHits.length !== 1 ? 's' : ''} Use JSON.parse(JSON.stringify()) for Cloning`,
      'JSON.parse(JSON.stringify()) is a slow deep-clone pattern that strips undefined values, Dates, functions, and circular references. On large objects it causes noticeable UI lag.',
      'Replace with structuredClone() (supported in all modern browsers and LWC runtime) or a targeted spread/Object.assign for shallow clones.',
      { records: jsonCloneHits.slice(0, 50).map(h => ({ name: h.name, detail: 'JSON.parse(JSON.stringify()) — slow deep clone, use structuredClone()' })) }
    ));
  }

  // 26. Inline style mutation via JS (.style.)
  const styleMutationHits = sourceScan(/\.style\.(cssText\s*=|\w+\s*=)/);
  if (styleMutationHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${styleMutationHits.length} LWC Component${styleMutationHits.length !== 1 ? 's' : ''} Mutate Inline Styles via JavaScript`,
      'Directly mutating element.style in LWC bypasses the component\'s CSS encapsulation, breaks theme token inheritance, and causes style recalculations that degrade rendering performance.',
      'Replace inline style mutations with CSS class toggles (classList.add/remove) driven by reactive LWC properties. Use CSS custom properties for dynamic theming.',
      { records: styleMutationHits.slice(0, 50).map(h => ({ name: h.name, detail: 'element.style mutation — bypasses LWC CSS encapsulation' })) }
    ));
  }

  // 27. Large JS files — complexity flag (>500 lines)
  const largeBundleIds = new Set<string>();
  const largeBundleMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
  for (const r of jsResources) {
    const src: string = r.Source || '';
    const lineCount = (src.match(/\n/g) || []).length + 1;
    if (lineCount > 500) {
      largeBundleIds.add(r.LightningComponentBundleId);
    }
  }
  if (largeBundleIds.size > 0) {
    const largeNames = Array.from(largeBundleIds).map(id => largeBundleMap.get(id) || id);
    items.push(createDebtItem(
      'lwc', 'medium',
      `${largeBundleIds.size} LWC Component${largeBundleIds.size !== 1 ? 's' : ''} Exceed 500 Lines of JavaScript`,
      'LWC components with >500 lines of JavaScript are doing too much. Large components are hard to test, maintain, and reuse, and contribute to slow initial render times.',
      'Split large components into smaller, focused child components. Extract business logic into ES modules (utility files) imported by the component.',
      { records: largeNames.slice(0, 50).map(name => ({ name, detail: 'JS file >500 lines — consider decomposing into smaller components' })) }
    ));
  }

  // ── HTML template checks ──────────────────────────────────────────────────────

  // Helper: scan HTML resources
  function htmlScan(
    pattern: RegExp,
    counterPattern?: RegExp
  ): { bundleId: string; name: string }[] {
    const hits: { bundleId: string; name: string }[] = [];
    const bundleMap2 = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    for (const r of htmlResources) {
      const src: string = r.Source || '';
      if (!pattern.test(src)) continue;
      if (counterPattern && counterPattern.test(src)) continue;
      const name = bundleMap2.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!hits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        hits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
    return hits;
  }

  // 28. Deprecated if:true / if:false directives
  const ifTrueHits = htmlScan(/\bif:(true|false)\b/);
  if (ifTrueHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${ifTrueHits.length} LWC Component${ifTrueHits.length !== 1 ? 's' : ''} Use Deprecated if:true / if:false Directives`,
      'if:true and if:false were deprecated in API v57 and removed in v60. Components using them are on old API versions and will break when the org enforces minimum API versions.',
      'Replace if:true={expr} with lwc:if={expr} and if:false={expr} with lwc:if={!expr} or lwc:else. Requires API v57+.',
      { records: ifTrueHits.slice(0, 50).map(h => ({ name: h.name, detail: 'if:true/if:false — deprecated in v57, removed in v60; migrate to lwc:if' })) }
    ));
  }

  // 29. for:each without key — forces full list re-render
  // Check per-occurrence: a for:each is only safe if key= appears within ~200 chars after it
  // in the same template element. A file-level key= counterPattern is too broad — a file with
  // one keyed loop and one unkeyed loop would pass the file-level check entirely.
  const forEachHitsRaw: { bundleId: string; name: string }[] = [];
  {
    const bundleMap3 = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    for (const r of htmlResources) {
      const src: string = r.Source || '';
      if (!/for:each=/.test(src)) continue;
      // Check each for:each occurrence individually
      const forEachRe = /for:each=/g;
      let fmatch: RegExpExecArray | null;
      let hasUnkeyed = false;
      while ((fmatch = forEachRe.exec(src)) !== null) {
        const window = src.slice(fmatch.index, fmatch.index + 200);
        if (!/\bkey=/.test(window)) { hasUnkeyed = true; break; }
      }
      if (!hasUnkeyed) continue;
      const name = bundleMap3.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!forEachHitsRaw.find(h => h.bundleId === r.LightningComponentBundleId)) {
        forEachHitsRaw.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (forEachHitsRaw.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${forEachHitsRaw.length} LWC Component${forEachHitsRaw.length !== 1 ? 's' : ''} Use for:each Without a key Attribute`,
      'Omitting the key attribute on for:each items forces LWC to destroy and recreate all list items on every render cycle instead of patching only changed items. This is a major performance issue for any list with more than a handful of items.',
      'Add a unique key={item.Id} or key={item.uniqueField} to the direct child element inside every for:each loop.',
      { records: forEachHitsRaw.slice(0, 50).map(h => ({ name: h.name, detail: 'for:each without key — full list re-render on every change' })) }
    ));
  }

  // 30. Inline style attributes in templates
  const inlineStyleHits = htmlScan(/\bstyle=["'][^"']/);
  if (inlineStyleHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${inlineStyleHits.length} LWC Component${inlineStyleHits.length !== 1 ? 's' : ''} Use Inline style= Attributes in Templates`,
      'Hardcoded inline styles in LWC templates bypass SLDS theme tokens, break dark mode and high-contrast accessibility themes, and are not scoped by Shadow DOM CSS encapsulation.',
      'Replace inline styles with CSS classes defined in the component\'s .css file. Use CSS custom properties (var(--slds-...)) for dynamic theming.',
      { records: inlineStyleHits.slice(0, 50).map(h => ({ name: h.name, detail: 'inline style= attribute in template — bypasses SLDS tokens and theming' })) }
    ));
  }

  // ── FlexiPage checks ──────────────────────────────────────────────────────────

  // 33. CustomEvent with bubbles:true AND composed:true — AppExchange security rule
  const composedBubbleHits = sourceScan(/bubbles\s*:\s*true[\s\S]{0,100}composed\s*:\s*true|composed\s*:\s*true[\s\S]{0,100}bubbles\s*:\s*true/);
  if (composedBubbleHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${composedBubbleHits.length} LWC Component${composedBubbleHits.length !== 1 ? 's' : ''} Fire Events with bubbles:true AND composed:true`,
      'CustomEvents with both bubbles:true and composed:true cross Shadow DOM boundaries and can expose internal component data to parent components in the page — including components from other namespaces. This is flagged by AppExchange security review.',
      'Set composed:false unless there is a specific requirement to cross Shadow DOM boundaries. If cross-boundary propagation is needed, use Lightning Message Service (LMS) instead.',
      { records: composedBubbleHits.slice(0, 50).map(h => ({ name: h.name, detail: 'CustomEvent bubbles:true + composed:true — Shadow DOM boundary breach risk' })) }
    ));
  }

  // 34. Hard-coded SLDS class overrides in CSS (c-scoped overrides breaking theme)
  const sldsOverrideHits: { bundleId: string; name: string }[] = [];
  const cssBundleMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
  for (const r of cssResources) {
    const src: string = r.Source || '';
    // Flag CSS that overrides SLDS variables with hardcoded hex/rgb values instead of tokens
    if (/(#[0-9a-fA-F]{3,6}|rgb\s*\(|rgba\s*\()[\s\S]{0,200}\.slds-|\.slds-[\s\S]{0,200}(#[0-9a-fA-F]{3,6}|rgb\s*\(|rgba\s*\()/.test(src)) {
      const name = cssBundleMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!sldsOverrideHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        sldsOverrideHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (sldsOverrideHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${sldsOverrideHits.length} LWC Component${sldsOverrideHits.length !== 1 ? 's' : ''} Override SLDS Classes with Hardcoded Colors`,
      'Overriding SLDS classes with hardcoded hex or RGB values bypasses the Salesforce design token system. These components will not respect org-level theme customisations, dark mode, or high-contrast accessibility modes.',
      'Replace hardcoded color values with SLDS design tokens (var(--slds-g-color-*)). Use CSS custom properties scoped to the component for any non-SLDS styling.',
      { records: sldsOverrideHits.slice(0, 50).map(h => ({ name: h.name, detail: 'SLDS class override with hardcoded color — breaks theme tokens and accessibility' })) }
    ));
  }

  // 35. LMS / EmpApi subscriptions not unsubscribed in disconnectedCallback
  const leakySubscriptionHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    const LMS_IMPORT = /from\s+['"]lightning\/messageService['"]/;
    const EMPAPI_IMPORT = /from\s+['"]lightning\/empApi['"]/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!(LMS_IMPORT.test(src) || EMPAPI_IMPORT.test(src))) continue;
      const connBody = extractMethodBody(src, 'connectedCallback');
      if (!connBody || !/subscribe\s*\(/.test(connBody)) continue;
      const disconnBody = extractMethodBody(src, 'disconnectedCallback');
      if (disconnBody && /unsubscribe\s*\(/.test(disconnBody)) continue;
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!leakySubscriptionHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        leakySubscriptionHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (leakySubscriptionHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${leakySubscriptionHits.length} LWC Component${leakySubscriptionHits.length !== 1 ? 's' : ''} Subscribe to LMS or EmpApi Without Unsubscribing`,
      'Components that call subscribe() from lightning/messageService or lightning/empApi without a matching unsubscribe() in disconnectedCallback hold live subscriptions after the component is removed from the DOM. This causes memory leaks and can trigger handler callbacks on a destroyed component, leading to errors.',
      'Store the subscription reference (e.g. this.subscription = subscribe(...)) and call unsubscribe(this.subscription) inside disconnectedCallback to clean up when the component is removed.',
      { records: leakySubscriptionHits.slice(0, 50).map(h => ({ name: h.name, detail: 'subscribe() without unsubscribe() in disconnectedCallback — memory leak' })) }
    ));
  }

  // 36. Imperative wire-adaptable calls in connectedCallback (repeated per-component setup)
  const imperativeWireHits: { bundleId: string; name: string; detail: string }[] = [];
  {
    const WIRE_ADAPTABLE = [
      { fn: 'getPicklistValues', wire: '@wire(getPicklistValues' },
      { fn: 'getObjectInfo',     wire: '@wire(getObjectInfo' },
      { fn: 'getObjectInfos',    wire: '@wire(getObjectInfos' },
      { fn: 'getRecord',         wire: '@wire(getRecord' },
      { fn: 'getListUi',         wire: '@wire(getListUi' },
      { fn: 'getRelatedListInfo',wire: '@wire(getRelatedListInfo' },
    ];
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    // Extract connectedCallback body: text between connectedCallback() { ... }
    const CONNECTED_BODY = /connectedCallback\s*\(\s*\)\s*\{([\s\S]*?)\n\s*\}/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      const cbMatch = src.match(CONNECTED_BODY);
      if (!cbMatch) continue;
      const cbBody = cbMatch[1];
      const flagged: string[] = [];
      for (const { fn, wire } of WIRE_ADAPTABLE) {
        // Imperative call present in connectedCallback with a static (non-variable) first argument
        const imperativePattern = new RegExp(`\\b${fn}\\s*\\(\\s*[{'\`"]`);
        if (!imperativePattern.test(cbBody)) continue;
        // Skip if @wire is already used for the same function in this file
        if (src.includes(wire)) continue;
        flagged.push(fn);
      }
      if (flagged.length === 0) continue;
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!imperativeWireHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        imperativeWireHits.push({ bundleId: r.LightningComponentBundleId, name, detail: flagged.join(', ') });
      }
    }
  }
  if (imperativeWireHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${imperativeWireHits.length} LWC Component${imperativeWireHits.length !== 1 ? 's' : ''} Call Wire-Adaptable Functions Imperatively in connectedCallback`,
      'Calling getPicklistValues, getObjectInfo, getRecord, and similar Salesforce wire-adaptable functions imperatively in connectedCallback runs a fresh server request on every component instantiation. The @wire decorator caches results and re-renders reactively, making it more efficient and idiomatic.',
      'Replace imperative calls in connectedCallback with @wire declarations. Use the imperative style only when the parameters are genuinely dynamic and cannot be expressed as reactive wire properties.',
      { records: imperativeWireHits.slice(0, 50).map(h => ({ name: h.name, detail: `Imperative call(s): ${h.detail} — consider @wire` })) }
    ));
  }

  // 37. Redux store.subscribe() without cleanup in disconnectedCallback
  const reduxSubscribeHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    // store.subscribe( is the specific Redux pattern (not LMS/EmpApi already covered by check 35)
    const STORE_SUBSCRIBE = /\bstore\s*\.\s*subscribe\s*\(/;
    // Result stored as class property: this.xyz = store.subscribe(...)
    const RESULT_STORED = /\bthis\.\w+\s*=\s*\bstore\s*\.\s*subscribe\s*\(/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!STORE_SUBSCRIBE.test(src)) continue;
      // Flag if result is not stored (can never be cleaned up)
      // OR result is stored but disconnectedCallback doesn't call it.
      // Use extractMethodBody (brace-counting) so nested if/try blocks inside
      // disconnectedCallback don't cause false positives.
      const resultStored = RESULT_STORED.test(src);
      if (!resultStored) {
        // Result not stored — definitely leaky
      } else {
        const disconnBody = extractMethodBody(src, 'disconnectedCallback');
        if (disconnBody && /this\.\w+\s*\(\s*\)/.test(disconnBody)) continue;
      }
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!reduxSubscribeHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        reduxSubscribeHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (reduxSubscribeHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${reduxSubscribeHits.length} LWC Component${reduxSubscribeHits.length !== 1 ? 's' : ''} Subscribe to a Redux Store Without Unsubscribing`,
      'store.subscribe() returns an unsubscribe function that must be called in disconnectedCallback. Components that omit this keep closed tabs\' state and cart data in memory for the duration of the browser session, causing a compounding memory leak on every interaction.',
      'Store the return value of store.subscribe() in a class property (e.g. this.unsubscribeStore = store.subscribe(...)). Call this.unsubscribeStore() inside disconnectedCallback. Also remove any entries from global store maps (e.g. window.reduxStores) on disconnect.',
      { records: reduxSubscribeHits.slice(0, 50).map(h => ({ name: h.name, detail: 'store.subscribe() without disconnectedCallback cleanup — memory leak' })) }
    ));
  }

  // 38. Production logging flags left enabled (ENABLE_LOGGING, useLogger, debugMode etc.)
  const prodLoggingHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    const LOGGING_FLAG = /\b(ENABLE_LOGGING|useLogger|enableLogging|debugMode|logEnabled|ENABLE_DEBUG|withDiff)\s*[=:]\s*true\b/i;
    const HAS_CONSOLE = /\bconsole\.(log|warn|info|error|debug)\s*\(/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!LOGGING_FLAG.test(src)) continue;
      if (!HAS_CONSOLE.test(src)) continue; // require co-occurrence
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!prodLoggingHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        prodLoggingHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (prodLoggingHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${prodLoggingHits.length} LWC Component${prodLoggingHits.length !== 1 ? 's' : ''} Have Production Logging Flags Enabled`,
      'Debug logging flags (ENABLE_LOGGING, useLogger, debugMode, withDiff, etc.) are set to true alongside active console statements. In production these cause deep state copies, diff computations, and large object logging on every action — the browser retains those console objects in memory, with cost growing with cart/state size.',
      'Set all debug logging flags to false before deploying to production. Gate them behind a permission check or environment variable rather than hardcoding true. Consider removing console statements entirely or replacing with a structured logging service.',
      { records: prodLoggingHits.slice(0, 50).map(h => ({ name: h.name, detail: 'Debug logging flag enabled in production — memory and performance cost on every action' })) }
    ));
  }

  // 39. sessionStorage accumulation — dynamic keys with no cleanup
  const sessionStorageHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    // Dynamic key: sessionStorage.setItem( where key is not a plain string literal
    const DYNAMIC_SETITEM = /sessionStorage\.setItem\s*\(\s*(?!['"]\w+['"])[^)]+\)/;
    const HAS_CLEANUP = /sessionStorage\.(removeItem|clear)\s*\(/;
    // Loop context or repeated-call pattern
    const LOOP_OR_HANDLER = /(?:for|while)\s*\([^)]*\)[^{]*\{[\s\S]*?sessionStorage\.setItem|(?:handle|process|load|fetch)\w*\s*\([^)]*\)\s*\{[\s\S]*?sessionStorage\.setItem/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!DYNAMIC_SETITEM.test(src)) continue;
      if (HAS_CLEANUP.test(src)) continue;
      if (!LOOP_OR_HANDLER.test(src)) continue;
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!sessionStorageHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        sessionStorageHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (sessionStorageHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${sessionStorageHits.length} LWC Component${sessionStorageHits.length !== 1 ? 's' : ''} Write to sessionStorage With Dynamic Keys and No Cleanup`,
      'Components writing to sessionStorage with dynamic keys (record IDs, customer IDs) without removeItem or clear create unbounded storage growth — every customer or record visited adds entries that persist for the shift. Full API responses stored this way can exhaust the 5–10 MB sessionStorage limit and block the main thread on read/write.',
      'Evict sessionStorage entries when an interaction closes (in disconnectedCallback or a session-end event). Use a fixed-size cache with LRU eviction for repeated lookups. Avoid storing full API responses — store only the fields needed.',
      { records: sessionStorageHits.slice(0, 50).map(h => ({ name: h.name, detail: 'sessionStorage.setItem with dynamic key, no removeItem/clear — unbounded accumulation' })) }
    ));
  }

  // 40. Double JSON.stringify — nested serialization anti-pattern
  const doubleStringifyHits = sourceScan(/JSON\.stringify\s*\(\s*[\s\S]{0,200}JSON\.stringify\s*\(/);
  if (doubleStringifyHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${doubleStringifyHits.length} LWC Component${doubleStringifyHits.length !== 1 ? 's' : ''} Use Nested JSON.stringify (Double Serialization)`,
      'Calling JSON.stringify() inside another JSON.stringify() serializes data twice — the inner call produces a JSON string, which the outer call then escapes as a string-within-a-string. This inflates payload size by ~30–50%, wastes CPU on redundant serialization, and produces malformed data structures that require double-parsing on the receiving end.',
      'Remove the inner JSON.stringify() call. Pass the raw object to the outer serializer. If storing in sessionStorage or sending as a request body, serialize once at the boundary.',
      { records: doubleStringifyHits.slice(0, 50).map(h => ({ name: h.name, detail: 'Nested JSON.stringify() — double serialization, inflated payload size' })) }
    ));
  }

  // 41. loadScript usage — third-party scripts run inside LWS sandbox
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    const LOAD_SCRIPT_IMPORT = /from\s+['"]lightning\/platformResourceLoader['"]/;
    const LOAD_SCRIPT_CALL = /\bloadScript\s*\(/;
    const ANALYTICS_NAMES = /quantum|analytics|metric|tracking|gtm|datadog|newrelic|heap|fullstory|pendo|segment|mixpanel/i;
    const BASE_COMPONENT = /^(base|mixin|util|utils|common|shared)/i;
    const seenBundles41 = new Set<string>();
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!LOAD_SCRIPT_IMPORT.test(src) || !LOAD_SCRIPT_CALL.test(src)) continue;
      if (seenBundles41.has(r.LightningComponentBundleId)) continue;
      seenBundles41.add(r.LightningComponentBundleId);
      const bundleName: string = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      const isBase = BASE_COMPONENT.test(bundleName);
      const hasAnalyticsName = ANALYTICS_NAMES.test(src);
      const severity: 'high' | 'medium' = (isBase || hasAnalyticsName) ? 'high' : 'medium';
      const detail = isBase
        ? 'loadScript in a base/shared component — LWS overhead inherited by all extending components'
        : hasAnalyticsName
          ? 'loadScript loading analytics/tracking script — heavy DOM access proxied by LWS'
          : 'loadScript — third-party script runs inside LWS sandbox, all DOM/global access proxied';
      items.push(createDebtItem(
        'lwc', severity,
        `LWC Component "${bundleName}" Uses loadScript — LWS Sandbox Overhead`,
        'Scripts loaded via loadScript from lightning/platformResourceLoader execute inside the Lightning Web Security (LWS) sandbox. Every DOM operation and cross-namespace object access the script performs is intercepted and proxied by LWS, adding computation and memory overhead that compounds under concurrent sessions. This was the root cause pattern in high-profile LWS performance incidents.',
        'For DOM-heavy third-party scripts (analytics, session recording, A/B testing), use the "elevated" loadScript pattern to load the script outside the LWS sandbox. For lightweight utility scripts, consider inlining them or bundling into the LWC. Review whether each loadScript is necessary in production.',
        { name: bundleName, detail }
      ));
    }
  }

  // 42. Global namespace writes — window.x = ... accumulates under LWS
  const globalWriteHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    const STANDARD_PROPS = /window\.(location|document|history|screen|performance|console|navigator|onload|onerror|onbeforeunload|addEventListener|removeEventListener|dispatchEvent)\b/;
    // Object/array writes and bracket-notation dynamic writes — the accumulation patterns
    const GLOBAL_OBJECT_WRITE = /window\.\w+\s*=\s*[\[{]|window\.\w+\s*=\s*(?!null\b|false\b|undefined\b|true\b)\w|window\s*\[\s*\w|window\.\w+\s*\[/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!GLOBAL_OBJECT_WRITE.test(src)) continue;
      // Skip if only standard property assignments
      const strippedStandard = src.replace(new RegExp(STANDARD_PROPS.source, 'g'), '');
      if (!GLOBAL_OBJECT_WRITE.test(strippedStandard)) continue;
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!globalWriteHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        globalWriteHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (globalWriteHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${globalWriteHits.length} LWC Component${globalWriteHits.length !== 1 ? 's' : ''} Write to the Global window Namespace`,
      'Writing objects or arrays to window (e.g. window.reduxStores[id] = state) pollutes the global namespace. Under Lightning Web Security (LWS), every subsequent cross-component access to these global properties is intercepted by the LWS proxy membrane, adding CPU and memory overhead that compounds with each entry added to the namespace.',
      'Move shared state into a dedicated LWC service component or use Lightning Message Service instead of global window properties. If global state is unavoidable, remove entries explicitly in disconnectedCallback to prevent accumulation.',
      { records: globalWriteHits.slice(0, 50).map(h => ({ name: h.name, detail: 'window.x = object/array or window[key] — global namespace write, LWS proxy overhead' })) }
    ));
  }

  // 43. Excessive @api properties per component (10+ logical properties)
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    const seenBundles43 = new Set<string>();
    for (const r of jsResources) {
      const src: string = r.Source || '';
      const allApiMatches = src.match(/@api\b/g) || [];
      if (allApiMatches.length < 10) continue;
      // Deduplicate getter/setter pairs: count @api get and @api set separately, then halve pairs
      const getterCount = (src.match(/@api\s+get\s+\w+/g) || []).length;
      const setterCount = (src.match(/@api\s+set\s+\w+/g) || []).length;
      const pairedCount = Math.min(getterCount, setterCount);
      const logicalCount = allApiMatches.length - pairedCount; // subtract one occurrence per pair
      if (logicalCount < 10) continue;
      if (seenBundles43.has(r.LightningComponentBundleId)) continue;
      seenBundles43.add(r.LightningComponentBundleId);
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      const severity: 'high' | 'medium' = logicalCount >= 20 ? 'high' : 'medium';
      items.push(createDebtItem(
        'lwc', severity,
        `LWC Component "${name}" Has ${logicalCount} Public @api Properties`,
        `Under Lightning Web Security (LWS), every @api property access crossing a component boundary is wrapped in a proxy. Components with ${logicalCount} public properties create a large proxy surface — in deeply nested component trees this overhead compounds on every render cycle and property change.`,
        'Reduce @api surface by grouping related properties into a single configuration object (@api config = {}). Move rarely-changing properties to Custom Metadata or wire adapters. Target fewer than 10 logical @api properties per component.',
        { name, detail: `${logicalCount} logical @api properties — large LWS proxy surface` }
      ));
    }
  }

  // 44. postMessage without origin validation — security and LWS cross-namespace risk
  const postMessageHits: { bundleId: string; name: string }[] = [];
  {
    const bMap = new Map(lwcBundles.map((b: any) => [b.Id, b.DeveloperName]));
    // Only window-level message listeners (not this.template — those are component-scoped)
    const WINDOW_MSG_LISTENER = /window\s*\.\s*addEventListener\s*\(\s*['"]message['"]/;
    // Origin validation patterns: event.origin, e.origin, trustedOrigins, ALLOWED_ORIGINS
    const ORIGIN_CHECK = /(?:event|e|msg|ev)\s*\.\s*origin\b|trustedOrigins|ALLOWED_ORIGINS|allowedOrigins/;
    for (const r of jsResources) {
      const src: string = r.Source || '';
      if (!WINDOW_MSG_LISTENER.test(src)) continue;
      // Extract named handler — find handler name from addEventListener call
      const handlerMatch = src.match(/window\s*\.\s*addEventListener\s*\(\s*['"]message['"]\s*,\s*(?:this\.)?(\w+)/);
      let checkSrc = src;
      if (handlerMatch) {
        // Use brace-counting extraction so origin checks inside nested if/try blocks are found
        const handlerName = handlerMatch[1];
        const handlerStartRe = new RegExp(handlerName + '\\s*\\([^)]*\\)\\s*\\{');
        const hm = handlerStartRe.exec(src);
        if (hm) {
          const hstart = hm.index + hm[0].length - 1;
          let hdepth = 0, hbody = '';
          for (let hi = hstart; hi < src.length; hi++) {
            if (src[hi] === '{') hdepth++;
            else if (src[hi] === '}') { hdepth--; if (hdepth === 0) { hbody = src.slice(hstart + 1, hi); break; } }
          }
          if (hbody) checkSrc = hbody;
        }
      }
      if (ORIGIN_CHECK.test(checkSrc)) continue;
      const name = bMap.get(r.LightningComponentBundleId) || r.LightningComponentBundleId;
      if (!postMessageHits.find(h => h.bundleId === r.LightningComponentBundleId)) {
        postMessageHits.push({ bundleId: r.LightningComponentBundleId, name });
      }
    }
  }
  if (postMessageHits.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${postMessageHits.length} LWC Component${postMessageHits.length !== 1 ? 's' : ''} Listen to window postMessage Without Origin Validation`,
      'window.addEventListener("message") handlers without event.origin validation accept messages from any origin. Under LWS, cross-namespace postMessage is intercepted by the security membrane — unvalidated handlers are both a security vulnerability (cross-origin script injection) and a performance concern as LWS proxies every message object crossing namespace boundaries.',
      'Add an origin check at the top of every message handler: if (event.origin !== window.location.origin) return. For known third-party integrations, validate against an explicit allowlist of trusted origins.',
      { records: postMessageHits.slice(0, 50).map(h => ({ name: h.name, detail: 'window message listener without event.origin check — cross-origin vulnerability + LWS overhead' })) }
    ));
  }

  // 31. Stale FlexiPages not modified in 2+ years
  const stalePages = flexiPages.filter((p: any) => p.LastModifiedDate && new Date(p.LastModifiedDate) < twoYearsAgo);
  if (stalePages.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${stalePages.length} Lightning Page${stalePages.length !== 1 ? 's' : ''} Not Modified in 2+ Years`,
      'Lightning pages not updated in over 2 years may reference deprecated components, old API versions, or removed fields. They accumulate maintenance burden and slow down org audits.',
      'Review stale Lightning pages. Delete those no longer assigned, update components on active pages, and document the owner and purpose of each page.',
      { records: stalePages.slice(0, 50).map((p: any) => ({ name: p.DeveloperName, detail: `Last modified: ${new Date(p.LastModifiedDate).toLocaleDateString()} · ${p.Type}` })) }
    ));
  }

  // 32. High total FlexiPage count — governance flag
  if (flexiPages.length > 50) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${flexiPages.length} Lightning Pages Configured — Governance Review Recommended`,
      'A high number of Lightning pages is difficult to govern. Each page must be assigned, maintained, and kept compatible with component updates.',
      'Audit all Lightning pages. Establish a governance process with named owners. Delete unassigned pages and consolidate objects that have excessive page variants.',
      { count: flexiPages.length }
    ));
  }

  // 10. FlexiPage sprawl — multiple record pages per object
  const pagesByObject: Record<string, number> = {};
  flexiPages
    .filter((p: any) => p.Type === 'RecordPage' && p.EntityDefinitionId)
    .forEach((p: any) => {
      pagesByObject[p.EntityDefinitionId] = (pagesByObject[p.EntityDefinitionId] || 0) + 1;
    });
  const bloatedObjects = Object.entries(pagesByObject).filter(([_, count]) => count > 3);
  if (bloatedObjects.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${bloatedObjects.length} Objects with 4+ Lightning Record Pages`,
      'Multiple record pages per object indicates layout proliferation. Each page must be individually maintained and assigned via page assignments or record types.',
      'Consolidate record pages per object. Use Dynamic Forms and Dynamic Actions to replace page proliferation with a single adaptive page.',
      { records: bloatedObjects.map(([obj, count]) => ({ name: obj, detail: `${count} record pages` })) }
    ));
  }

  // ── Visualforce Checks ────────────────────────────────────────────────────────

  const vfPages: any[] = data.vfPages || [];

  // VF-1: Active Visualforce pages found — migration debt
  if (vfPages.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${vfPages.length} Visualforce Page${vfPages.length !== 1 ? 's' : ''} in Org — Legacy UI Technology`,
      'Visualforce is a legacy page framework. Pages on old API versions are incompatible with newer platform features, SLDS theming, and mobile accessibility. Salesforce has no plans to retire VF but all new development should use LWC.',
      'Audit Visualforce pages by usage. Replace high-traffic pages with LWC-based Lightning pages. Remove unused VF pages. Prioritize any VF pages in the Service Console or Experience Cloud.',
      { records: vfPages.slice(0, 50).map((p: any) => ({ name: p.Name, detail: `API v${p.ApiVersion}${!p.Description ? ' — no description' : ''}` })) }
    ));
  }

  // VF-2: Visualforce pages on old API versions (<v50)
  const vfOutdated = vfPages.filter((p: any) => p.ApiVersion && p.ApiVersion < 50);
  if (vfOutdated.length > 0) {
    items.push(createDebtItem(
      'lwc', 'high',
      `${vfOutdated.length} Visualforce Page${vfOutdated.length !== 1 ? 's' : ''} on Old API Versions (< v50)`,
      'Visualforce pages on API versions below v50 miss significant platform security patches and SLDS updates. These pages may not render correctly in modern browsers or Salesforce mobile.',
      'Update VF page API versions to the current version (v62+). Test each page after updating as API version changes can affect controller behavior.',
      { records: vfOutdated.slice(0, 30).map((p: any) => ({ name: p.Name, detail: `API v${p.ApiVersion}` })) }
    ));
  }

  // VF-3: Visualforce pages without descriptions
  const vfNoDesc = vfPages.filter((p: any) => !p.Description || p.Description.trim() === '');
  if (vfNoDesc.length > 0) {
    items.push(createDebtItem(
      'lwc', 'low',
      `${vfNoDesc.length} Visualforce Page${vfNoDesc.length !== 1 ? 's' : ''} Without Descriptions`,
      'Undocumented VF pages make it impossible to identify purpose, controller dependencies, or migration priority during audits.',
      'Add descriptions to all VF pages documenting their business purpose, controller class, and whether they are a migration candidate.',
      { records: vfNoDesc.slice(0, 30).map((p: any) => ({ name: p.Name, detail: `API v${p.ApiVersion} — no description` })) }
    ));
  }

  // VF-4: Visualforce pages available in Salesforce Mobile (IsAvailableInTouch)
  const vfMobileEnabled = vfPages.filter((p: any) => p.IsAvailableInTouch === true);
  if (vfMobileEnabled.length > 0) {
    items.push(createDebtItem(
      'lwc', 'medium',
      `${vfMobileEnabled.length} Visualforce Page${vfMobileEnabled.length !== 1 ? 's' : ''} Enabled for Salesforce Mobile — Poor UX`,
      'Visualforce pages enabled for Salesforce Mobile deliver poor mobile user experience. VF was never designed for mobile and lacks responsive layouts, native mobile gestures, and offline support.',
      'Migrate mobile-enabled VF pages to LWC which renders natively in the Salesforce mobile app. Prioritize these over desktop-only VF pages.',
      { records: vfMobileEnabled.slice(0, 30).map((p: any) => ({ name: p.Name, detail: 'IsAvailableInTouch = true — VF in mobile app' })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return {
    category: 'Lightning Web Components',
    score: Math.max(0, maxScore - deductions),
    maxScore,
    percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100),
    items
  };
}

export function assessOmniStudio(data: OmniStudioData): CategoryScore {
  const items: DebtItem[] = [];

  if (!data.installed) {
    return { category: 'OmniStudio', score: 100, maxScore: 100, percentage: 100, items: [] };
  }

  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

  // ── OmniScripts ──────────────────────────────────────────────────────────────

  const inactiveScripts = data.omniScripts.filter((s: any) => !s.IsActive);
  if (inactiveScripts.length > 0) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${inactiveScripts.length} Inactive OmniScripts`,
      'OmniScripts that are not active are not deployed to end users but still exist as metadata debt.',
      'Review inactive OmniScripts. Activate scripts that are ready, or delete unused ones to reduce maintenance overhead.',
      { records: inactiveScripts.map((s: any) => ({ name: s.Name, detail: `${s.Type}/${s.SubType || ''}` })) }
    ));
  }

  const noDescScripts = data.omniScripts.filter((s: any) => !s.Description || s.Description.trim() === '');
  if (noDescScripts.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${noDescScripts.length} OmniScripts Without Descriptions`,
      'OmniScripts without descriptions make it difficult to understand purpose and ownership.',
      'Add descriptions to all OmniScripts documenting their purpose, owning team, and related business process.',
      { records: noDescScripts.map((s: any) => ({ name: s.Name })) }
    ));
  }

  const staleScripts = data.omniScripts.filter((s: any) => s.LastModifiedDate && new Date(s.LastModifiedDate) < twoYearsAgo);
  if (staleScripts.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${staleScripts.length} OmniScripts Not Modified in 2+ Years`,
      'Long-unchanged OmniScripts may be outdated, use deprecated elements, or no longer serve active business processes.',
      'Review stale OmniScripts with business stakeholders. Deactivate or archive scripts that are no longer needed.',
      { records: staleScripts.map((s: any) => ({ name: s.Name, detail: new Date(s.LastModifiedDate).toLocaleDateString() })) }
    ));
  }

  // Version sprawl — multiple active versions of same script
  const scriptVersionGroups: Record<string, number> = {};
  data.omniScripts.filter((s: any) => s.IsActive).forEach((s: any) => {
    const key = `${s.Type}/${s.SubType || s.Name}`;
    scriptVersionGroups[key] = (scriptVersionGroups[key] || 0) + 1;
  });
  const versionSprawl = Object.entries(scriptVersionGroups).filter(([, count]) => count > 1);
  if (versionSprawl.length > 0) {
    items.push(createDebtItem('omniStudio', 'high',
      `${versionSprawl.length} OmniScript Types with Multiple Active Versions`,
      'Multiple active versions of the same OmniScript type creates ambiguity about which version is authoritative and increases maintenance burden.',
      'Deactivate older versions and ensure only one version per OmniScript type is active at any time.',
      { records: versionSprawl.map(([name, count]) => ({ name, detail: `${count} active versions` })) }
    ));
  }

  // Test Mode scripts — should never be active in production
  const testModeScripts = data.omniScripts.filter((s: any) => s.IsActive && s.IsTestMode);
  if (testModeScripts.length > 0) {
    items.push(createDebtItem('omniStudio', 'critical',
      `${testModeScripts.length} Active OmniScripts in Test Mode`,
      'OmniScripts with Test Mode enabled expose debugging information to end users and bypass production validation logic. This should never be active in production.',
      'Disable Test Mode on all active OmniScripts immediately. Test Mode is only for developer sandboxes.',
      { records: testModeScripts.map((s: any) => ({ name: s.Name, detail: `${s.Type}/${s.SubType || ''}` })) }
    ));
  }

  const testModeIPs = data.integrationProcedures.filter((ip: any) => ip.IsActive && ip.IsTestMode);
  if (testModeIPs.length > 0) {
    items.push(createDebtItem('omniStudio', 'critical',
      `${testModeIPs.length} Active Integration Procedures in Test Mode`,
      'Active Integration Procedures in Test Mode expose debugging output and bypass production logic. This is a critical configuration error in production.',
      'Disable Test Mode on all active Integration Procedures immediately.',
      { records: testModeIPs.map((ip: any) => ({ name: ip.Name })) }
    ));
  }

  // ── Integration Procedures ───────────────────────────────────────────────────

  const inactiveIPs = data.integrationProcedures.filter((ip: any) => !ip.IsActive);
  if (inactiveIPs.length > 0) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${inactiveIPs.length} Inactive Integration Procedures`,
      'Inactive Integration Procedures represent undeployed or orphaned automation logic.',
      'Review inactive Integration Procedures. Activate those that are ready for use or delete unused ones.',
      { records: inactiveIPs.map((ip: any) => ({ name: ip.Name })) }
    ));
  }

  const noDescIPs = data.integrationProcedures.filter((ip: any) => !ip.Description || ip.Description.trim() === '');
  if (noDescIPs.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${noDescIPs.length} Integration Procedures Without Descriptions`,
      'Integration Procedures without descriptions make it difficult to understand data flow and dependencies.',
      'Add descriptions documenting input/output schema, calling OmniScripts, and owning team.',
      { records: noDescIPs.map((ip: any) => ({ name: ip.Name })) }
    ));
  }

  const staleIPs = data.integrationProcedures.filter((ip: any) => ip.LastModifiedDate && new Date(ip.LastModifiedDate) < twoYearsAgo);
  if (staleIPs.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${staleIPs.length} Integration Procedures Not Modified in 2+ Years`,
      'Stale Integration Procedures may have outdated logic or call deprecated APIs.',
      'Review stale Integration Procedures. Deactivate or delete those that are no longer called.',
      { records: staleIPs.map((ip: any) => ({ name: ip.Name, detail: new Date(ip.LastModifiedDate).toLocaleDateString() })) }
    ));
  }

  // ── DataRaptors / Data Transforms ────────────────────────────────────────────

  const inactiveDTs = data.dataTransforms.filter((dt: any) => !dt.IsActive);
  if (inactiveDTs.length > 0) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${inactiveDTs.length} Inactive DataRaptors / Data Transforms`,
      'Inactive DataRaptors represent unused data mapping logic that adds clutter and maintenance overhead.',
      'Delete DataRaptors that are no longer referenced by any OmniScript or Integration Procedure.',
      { records: inactiveDTs.map((dt: any) => ({ name: dt.Name, detail: dt.Type || '' })) }
    ));
  }

  const noDescDTs = data.dataTransforms.filter((dt: any) => !dt.Description || dt.Description.trim() === '');
  if (noDescDTs.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${noDescDTs.length} DataRaptors / Data Transforms Without Descriptions`,
      'DataRaptors without descriptions make it impossible to understand what objects and fields they map without opening each one.',
      'Add descriptions to all DataRaptors documenting source/target objects, owning OmniScript or IP, and data direction.',
      { records: noDescDTs.map((dt: any) => ({ name: dt.Name })) }
    ));
  }

  const staleDTs = data.dataTransforms.filter((dt: any) => dt.LastModifiedDate && new Date(dt.LastModifiedDate) < twoYearsAgo);
  if (staleDTs.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${staleDTs.length} DataRaptors / Data Transforms Not Modified in 2+ Years`,
      'Stale DataRaptors may reference deleted fields, outdated objects, or be completely orphaned.',
      'Review stale DataRaptors with the team. Delete those no longer referenced by active components.',
      { records: staleDTs.map((dt: any) => ({ name: dt.Name, detail: new Date(dt.LastModifiedDate).toLocaleDateString() })) }
    ));
  }

  // Turbo Extract not enabled on Extract DataRaptors
  const extractDTs = data.dataTransforms.filter((dt: any) => dt.IsActive && (dt.Type === 'Extract' || dt.Type === 'Retrieve'));
  const noTurboExtract = extractDTs.filter((dt: any) => !dt.IsTurboExtract);
  if (noTurboExtract.length > 0) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${noTurboExtract.length} Extract DataRaptors Without Turbo Extract`,
      'Turbo Extract is a Salesforce-recommended best practice for Extract-type DataRaptors. Without it, queries run in standard mode which is significantly slower on large data volumes.',
      'Enable Turbo Extract on all Extract-type DataRaptors. Open each DataRaptor and check the Turbo Extract option.',
      { records: noTurboExtract.map((dt: any) => ({ name: dt.Name })) }
    ));
  }

  // ── FlexCards ────────────────────────────────────────────────────────────────

  const inactiveCards = data.flexCards.filter((c: any) => !c.IsActive);
  if (inactiveCards.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${inactiveCards.length} Inactive FlexCards`,
      'Inactive FlexCards are not visible to users but remain as maintenance overhead.',
      'Review inactive FlexCards. Activate those that are ready or delete unused ones.',
      { records: inactiveCards.map((c: any) => ({ name: c.Name })) }
    ));
  }

  const staleCards = data.flexCards.filter((c: any) => c.LastModifiedDate && new Date(c.LastModifiedDate) < twoYearsAgo);
  if (staleCards.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${staleCards.length} FlexCards Not Modified in 2+ Years`,
      'Stale FlexCards may display outdated data or reference deprecated components.',
      'Review stale FlexCards with stakeholders. Deactivate or delete those that are no longer in use.',
      { records: staleCards.map((c: any) => ({ name: c.Name, detail: new Date(c.LastModifiedDate).toLocaleDateString() })) }
    ));
  }

  const noDescCards = data.flexCards.filter((c: any) => !c.Description || c.Description.trim() === '');
  if (noDescCards.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${noDescCards.length} FlexCards Without Descriptions`,
      'FlexCards without descriptions make it difficult to understand their purpose, owning team, or the OmniScript they support.',
      'Add descriptions to all FlexCards documenting their business purpose and related components.',
      { records: noDescCards.map((c: any) => ({ name: c.Name })) }
    ));
  }

  // ── Managed package version ───────────────────────────────────────────────────
  // Current Vlocity/OmniStudio managed package major version is 940+
  // Flag if below 930 (significantly outdated)
  if (data.flavor === 'managed' && data.managedPackageVersion) {
    const major = parseInt(data.managedPackageVersion.split('.')[0], 10);
    if (!isNaN(major) && major < 930) {
      items.push(createDebtItem('omniStudio', 'medium',
        `OmniStudio Managed Package Version ${data.managedPackageVersion} — Outdated`,
        'The installed Vlocity/OmniStudio managed package is significantly out of date. Older versions miss critical bug fixes, security patches, and compatibility updates for newer Salesforce API versions.',
        'Upgrade the OmniStudio managed package to the latest available version via the Salesforce AppExchange or your Vlocity/Salesforce representative.',
        { version: data.managedPackageVersion }
      ));
    }
  }

  // ── Volume flags ─────────────────────────────────────────────────────────────

  const totalDTs = data.dataTransforms.length;
  if (totalDTs > 100) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${totalDTs} DataRaptors / Data Transforms — High Volume`,
      'A large number of DataRaptors increases deployment complexity and the risk of conflicts during upgrades.',
      'Audit for duplicate or near-duplicate DataRaptors. Consolidate where possible and enforce a naming and ownership convention.',
      { count: totalDTs }
    ));
  }

  // ── LWC Runtime & Accessibility ──────────────────────────────────────────────

  const auraRuntimeScripts = data.auraRuntimeScripts || [];
  if (auraRuntimeScripts.length > 0) {
    items.push(createDebtItem('omniStudio', 'high',
      `${auraRuntimeScripts.length} Active OmniScripts Still Using Aura Runtime (LWC Disabled)`,
      'Salesforce retired the Aura-based OmniScript runtime. Active OmniScripts with IsLvtEnabled = false fail WCAG 2.1 AA accessibility requirements, lack keyboard navigation and ARIA support, and are on a deprecated execution path with no future investment.',
      'Enable the LWC runtime on all active OmniScripts. In Setup → OmniStudio, open each script and toggle the LWC Compilation setting. Test thoroughly before activating — LWC runtime may expose layout differences.',
      { records: auraRuntimeScripts.map((s: any) => ({ name: s.Name, detail: `${s.Type}/${s.SubType || ''}` })) }
    ));
  }

  // ── Integration Procedure error handling ─────────────────────────────────────

  const ipsNoErrorHandling = data.ipsNoErrorHandling || [];
  if (ipsNoErrorHandling.length > 0) {
    items.push(createDebtItem('omniStudio', 'high',
      `${ipsNoErrorHandling.length} Active Integration Procedures With No Error-Handling Element`,
      'Integration Procedures without a SetErrors or Throw element silently swallow API failures and return empty data to the calling OmniScript with no user feedback or logging. This leads to broken form flows and undetectable data corruption.',
      'Add a SetErrors or Throw element to every Integration Procedure to handle HTTP errors and unexpected empty responses. Route error paths to a dedicated error response structure.',
      { records: ipsNoErrorHandling.map((ip: any) => ({ name: ip.Name, detail: `${ip.Type}/${ip.SubType || ''}` })) }
    ));
  }

  // ── DataTransform type distribution ──────────────────────────────────────────

  const dtTypes = data.dataTransformTypes || {};
  const extractCount = (dtTypes['Retrieve'] || dtTypes['Extract'] || 0) as number;
  const turboCount = (dtTypes['RetrieveSObjectCollections'] || dtTypes['Turbo Extract'] || 0) as number;
  if (extractCount > 0 && turboCount === 0) {
    items.push(createDebtItem('omniStudio', 'medium',
      `${extractCount} Standard Extract DataRaptors — No Turbo Extract in Use`,
      'All Extract DataRaptors use the standard extraction engine. Salesforce recommends Turbo Extract for read-only SOQL retrievals — it bypasses the transformation engine and is significantly faster. Zero Turbo Extract usage signals a missed performance optimization opportunity.',
      'Audit Extract DataRaptors for candidates to convert to Turbo Extract. Any DataRaptor that only reads data (no complex mappings) is a conversion candidate.',
      { count: extractCount }
    ));
  } else if (extractCount > turboCount * 2 && extractCount > 5) {
    items.push(createDebtItem('omniStudio', 'low',
      `${extractCount} Standard Extract DataRaptors vs ${turboCount} Turbo Extract — Consider More Turbo Extract`,
      'Standard Extract DataRaptors significantly outnumber Turbo Extract DataRaptors. Salesforce recommends Turbo Extract for read-only retrievals as a performance best practice.',
      'Review standard Extract DataRaptors. Migrate simple read-only retrievals to Turbo Extract to reduce transaction time.',
      {}
    ));
  }

  // ── Naming conventions ────────────────────────────────────────────────────────

  const namingViolations = data.namingViolations || [];
  if (namingViolations.length > 0) {
    items.push(createDebtItem('omniStudio', 'low',
      `${namingViolations.length} OmniScripts With Spaces in Type or SubType`,
      'OmniScript Type and SubType should use PascalCase with no spaces. Spaces in the composite key break invocation by API name, cause issues in URL-based launching, and signal uncontrolled creation.',
      'Rename OmniScript Type/SubType fields to use PascalCase (e.g., "Address Change" → "AddressChange"). Update all references to the composite key.',
      { records: namingViolations.map((s: any) => ({ name: s.Name, detail: `Type: "${s.Type}" / SubType: "${s.SubType || ''}"` })) }
    ));
  }

  // ── Deprecated element types ──────────────────────────────────────────────────

  const remoteActionElements = data.remoteActionElements || [];
  if (remoteActionElements.length > 0) {
    items.push(createDebtItem('omniStudio', 'high',
      `${remoteActionElements.length} Active OmniScripts Using Deprecated Remote Action Elements`,
      'Remote Action elements (Visualforce-style Apex Remote Actions) are deprecated in OmniStudio. They are incompatible with the LWC runtime and headless OmniScript invocation, and receive no new platform investment.',
      'Replace Remote Action elements with Integration Procedure Action elements calling a properly structured Integration Procedure, or use DataRaptor Turbo Extract for data retrieval.',
      { records: remoteActionElements.map((e: any) => ({ name: e.ScriptName || e.Id, detail: `Element: ${e.ElementName}` })) }
    ));
  }

  // ── Legacy Knowledge article types ───────────────────────────────────────────

  const legacyKavTypes = data.legacyKavTypes || [];
  if (legacyKavTypes.length > 0) {
    items.push(createDebtItem('omniStudio', 'high',
      `${legacyKavTypes.length} Legacy Knowledge Article Type${legacyKavTypes.length !== 1 ? 's' : ''} Still in Schema (Pre-Spring '20 Migration Incomplete)`,
      'Legacy article type objects (e.g., FAQ__kav, HowTo__kav) from before the Spring 2020 unified Knowledge migration are still present. These objects are deprecated, receive no new platform investment, and create Knowledge search inconsistencies.',
      'Complete the Knowledge article type migration to the unified Knowledge__kav model. Use the Salesforce Knowledge Migration Tool and follow the Winter \'20 migration guide.',
      { records: legacyKavTypes.map((t: any) => ({ name: t.QualifiedApiName, detail: t.Label })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return {
    category: 'OmniStudio',
    score: Math.max(0, maxScore - deductions),
    maxScore,
    percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100),
    items
  };
}

export function assessPerformance(data: PerformanceData): CategoryScore {
  const items: DebtItem[] = [];

  // ── Apex Runtime ─────────────────────────────────────────────────────────────

  if (data.multiTriggerObjects.length > 0) {
    items.push(createDebtItem('performance', 'high',
      `${data.multiTriggerObjects.length} Objects with Multiple Active Triggers`,
      'Multiple triggers on the same object execute in an unpredictable order and can cause recursive firing, governor limit exhaustion, and hard-to-diagnose bugs.',
      'Consolidate all triggers per object into a single trigger using a trigger handler framework (e.g., FFLIB, TriggerHandler).',
      { records: data.multiTriggerObjects.map((t: any) => ({ name: t.obj, detail: `${t.count} triggers: ${(t.triggers || []).join(', ')}` })) }
    ));
  }

  if (data.batchConcurrent.length > 3) {
    items.push(createDebtItem('performance', 'high',
      `${data.batchConcurrent.length} Batch Apex Jobs Running Concurrently`,
      'Salesforce allows a maximum of 5 concurrent batch jobs. High concurrency consumes shared resources and can cause new batch submissions to fail or queue indefinitely.',
      'Review batch scheduling. Stagger batch start times and consider replacing short batch jobs with Queueable chains or Platform Events.',
      { records: data.batchConcurrent.map((j: any) => ({ name: j.ApexClass?.Name || j.Id, detail: j.Status })) }
    ));
  }

  if (data.traceFlagsActive.length > 0) {
    items.push(createDebtItem('performance', 'high',
      `${data.traceFlagsActive.length} Active Debug Trace Flags`,
      'Active trace flags force Salesforce to capture and store debug logs for every transaction on the traced entity. This adds measurable overhead to every DML operation, SOQL query, and Apex execution for that user or class.',
      'Remove all debug trace flags that are no longer needed. Use Developer Console or VS Code Developer Log sparingly during active debugging only.',
      { records: data.traceFlagsActive.map((f: any) => ({ name: f.TracedEntityId, detail: `Expires: ${f.ExpirationDate ? new Date(f.ExpirationDate).toLocaleDateString() : 'unknown'}` })) }
    ));
  }

  // ── Async Queue Depth ─────────────────────────────────────────────────────────

  if (data.asyncQueuedJobs.length > 50) {
    items.push(createDebtItem('performance', 'high',
      `${data.asyncQueuedJobs.length} Async Apex Jobs Queued (Batch/Queueable/Future)`,
      'A large backlog of queued async jobs indicates processing delays. Jobs waiting in queue are not executing, which can delay time-sensitive automation.',
      'Investigate the root cause of the queue backlog. Check for runaway recursion, batch chains, or a high-volume process flooding the queue.',
      { count: data.asyncQueuedJobs.length }
    ));
  }

  if (data.futureQueueable.length > 20) {
    items.push(createDebtItem('performance', 'medium',
      `${data.futureQueueable.length} Future/Queueable Jobs Pending`,
      'A large backlog of Future and Queueable jobs creates delays in asynchronous processing. Future methods are limited to 50 per Apex transaction and compete with batch jobs for the async queue.',
      'Review what is generating this volume of async jobs. Consider replacing @future methods with Queueable chains that offer more control over concurrency.',
      { count: data.futureQueueable.length }
    ));
  }

  const recentFailRate = data.recentFailedJobs.length;
  if (recentFailRate > 10) {
    items.push(createDebtItem('performance', 'high',
      `${recentFailRate} Async Apex Failures in the Last 30 Days`,
      'A high async job failure rate indicates recurring errors in batch, queueable, or future methods that are silently swallowed. Failed jobs may leave data in an inconsistent state.',
      'Review failed job error messages in Setup → Apex Jobs. Add robust error handling, retry logic, and alerting to async Apex jobs.',
      { records: data.recentFailedJobs.slice(0, 50).map((j: any) => ({ name: j.ApexClass?.Name || j.Id, detail: j.JobType })) }
    ));
  } else if (recentFailRate > 0) {
    items.push(createDebtItem('performance', 'medium',
      `${recentFailRate} Async Apex Failures in the Last 30 Days`,
      'Async Apex failures indicate errors in batch, queueable, or future methods that may leave data in an inconsistent state.',
      'Review failed job error messages in Setup → Apex Jobs. Add error handling and alerting to async Apex jobs.',
      { records: data.recentFailedJobs.slice(0, 50).map((j: any) => ({ name: j.ApexClass?.Name || j.Id, detail: j.JobType })) }
    ));
  }

  // ── Scheduled Jobs ─────────────────────────────────────────────────────────────

  if (data.scheduledApex.length > 20) {
    items.push(createDebtItem('performance', 'medium',
      `${data.scheduledApex.length} Scheduled Apex Jobs Waiting`,
      'A large number of scheduled jobs creates queue pressure, delays execution windows, and can cause jobs to be skipped if the org is busy. Salesforce enforces a maximum of 100 scheduled Apex jobs.',
      'Audit scheduled jobs. Consolidate similar jobs into a single scheduler, use a dispatcher pattern, and remove any stale or redundant schedules.',
      { records: data.scheduledApex.map((j: any) => ({ name: j.CronJobDetail?.Name || j.Id, detail: j.NextFireTime ? new Date(j.NextFireTime).toLocaleDateString() : '' })) }
    ));
  }

  if (data.scheduledFlows.length > 10) {
    items.push(createDebtItem('performance', 'medium',
      `${data.scheduledFlows.length} Active Scheduled Flows`,
      'Each scheduled flow creates background jobs that run at defined intervals. A high number of scheduled flows can flood the async queue and slow overall org performance.',
      'Review scheduled flows. Combine flows that run on the same schedule. Consider replacing with a single scheduled Apex job that handles multiple use cases.',
      { records: data.scheduledFlows.map((f: any) => ({ name: f.Label || f.ApiName })) }
    ));
  }

  // ── Flows ─────────────────────────────────────────────────────────────────────

  const flowsByObject: Record<string, string[]> = {};
  for (const f of data.recordTriggeredFlows) {
    const obj = (f as any).TriggerObjectOrEvent?.QualifiedApiName || f.ApiName?.split('_')[0] || 'Unknown';
    if (!flowsByObject[obj]) flowsByObject[obj] = [];
    flowsByObject[obj].push(f.Label || f.ApiName);
  }
  const heavyFlowObjects = Object.entries(flowsByObject).filter(([_, flows]) => flows.length > 3);
  if (heavyFlowObjects.length > 0) {
    items.push(createDebtItem('performance', 'medium',
      `${heavyFlowObjects.length} Objects with 4+ Record-Triggered Flows`,
      'Multiple record-triggered flows on the same object each execute synchronously on every save. Each additional flow increases DML transaction time and governor limit consumption.',
      'Consolidate record-triggered flows per object into a single flow using Decision elements to branch logic. This reduces transaction overhead and makes execution order predictable.',
      { records: heavyFlowObjects.map(([obj, flows]) => ({ name: obj, detail: `${flows.length} flows` })) }
    ));
  }

  // ── Platform Cache ────────────────────────────────────────────────────────────

  if (data.platformCachePartitions.length === 0) {
    items.push(createDebtItem('performance', 'low',
      'Platform Cache Not Configured',
      'Platform Cache is not enabled in this org. Without Platform Cache, repeated SOQL queries for static or rarely-changing data (org settings, picklist values, custom metadata) run on every transaction.',
      'Enable Platform Cache in Setup → Platform Cache. Allocate session cache for user-specific data and org cache for shared reference data. Update Apex to use Cache.Session or Cache.Org.',
      {}
    ));
  }

  // ── Data Model ────────────────────────────────────────────────────────────────

  if (data.wideObjects.length > 0) {
    items.push(createDebtItem('performance', 'medium',
      `${data.wideObjects.length} Custom Objects with 300+ Fields`,
      'Objects with an extremely high field count slow SOQL queries on that object (even when selecting a subset of fields), increase page load time for record layouts, and hit field-level security evaluation overhead.',
      'Audit field usage for these objects. Archive or delete unused fields. Consider child objects or external objects for rarely-used field groups.',
      { records: data.wideObjects.map((o: any) => ({ name: o.EntityDefinitionId, detail: `${o.expr0} fields` })) }
    ));
  }

  // ── UI & Lightning ────────────────────────────────────────────────────────────

  if (data.auraBundles.length > 50) {
    items.push(createDebtItem('performance', 'low',
      `${data.auraBundles.length} Aura Component Bundles Still Deployed`,
      'Aura components render slower than LWC equivalents. A large Aura footprint increases page load time and represents a migration gap to the more performant LWC framework.',
      'Prioritize migrating Aura components to LWC. Focus on components embedded in high-traffic record pages and service console layouts.',
      { records: data.auraBundles.map((b: any) => ({ name: b.DeveloperName })) }
    ));
  }

  if (data.heavyEntities.length > 0) {
    items.push(createDebtItem('performance', 'low',
      `${data.heavyEntities.length} Objects with 6+ Lightning Pages`,
      'Objects with many Lightning record pages indicate layout proliferation. Each page must be individually maintained, and having many pages assigned to the same object can slow page assignment resolution.',
      'Consolidate record pages per object. Use Dynamic Forms and Dynamic Actions to create a single adaptive page instead of multiple object-level page variants.',
      { records: data.heavyEntities.map((e: any) => ({ name: e.eid, detail: `${e.count} pages` })) }
    ));
  }

  // ── Observability ─────────────────────────────────────────────────────────────

  if (data.eventLogFiles.length === 0) {
    items.push(createDebtItem('performance', 'low',
      'Event Monitoring Not Producing Logs (Last 7 Days)',
      'No Event Log Files found for the past 7 days. Event Monitoring provides performance data on SOQL consumption, Apex CPU usage, and login patterns. Without it, performance regressions are difficult to detect.',
      'Verify Event Monitoring is enabled for this org (requires Event Monitoring add-on). If enabled, review Setup → Event Log Files to confirm log generation.',
      {}
    ));
  }

  // ── Stuck async jobs ──────────────────────────────────────────────────────────
  if ((data.stuckAsyncJobCount || 0) > 0) {
    items.push(createDebtItem('performance', 'high',
      `${data.stuckAsyncJobCount} Async Apex Jobs Stuck in Processing for 24+ Hours`,
      'Async jobs stuck in Processing or Holding for more than 24 hours indicate a hung batch, a deadlock, or a runaway job consuming a platform worker. Jobs queued behind them are blocked indefinitely.',
      'Check Setup → Apex Jobs for error messages on stuck jobs. Use AbortJob to terminate hung jobs. Investigate root cause — common causes include infinite loops, CPU exhaustion, or platform-level throttling.',
      {}
    ));
  }

  // ── Total active flow count ───────────────────────────────────────────────────
  if ((data.totalActiveFlowCount || 0) > 300) {
    items.push(createDebtItem('performance', 'medium',
      `${data.totalActiveFlowCount} Active Flows in Org`,
      'A very high number of active flows creates governance overhead and makes troubleshooting automation failures extremely difficult. Flow deployments also slow down org deployments as each active flow is evaluated.',
      'Audit active flows. Deactivate and delete flows no longer in use. Consolidate overlapping flows into fewer, well-designed automations. Aim to keep active flow count below 200.',
      {}
    ));
  }

  // ── Apex 5,000+ lines (severe tier) ──────────────────────────────────────────
  const veryLargeApexClasses = data.largeApexClasses.filter((c: any) => (c.LengthWithoutComments || 0) > 5000);
  if (veryLargeApexClasses.length > 0) {
    items.push(createDebtItem('performance', 'high',
      `${veryLargeApexClasses.length} Apex Classes Exceed 5,000 Lines`,
      'Apex classes over 5,000 lines are extreme outliers that severely violate the Single Responsibility Principle. They slow Apex compilation, make test coverage requirements harder to meet, and are prime candidates for governor limit failures due to method complexity.',
      'Immediately prioritize refactoring these classes. Break into domain-specific service classes, extract utilities, and adopt a layered architecture (handler, service, selector, domain).',
      { records: veryLargeApexClasses.map((c: any) => ({ name: c.Name, detail: `${c.LengthWithoutComments} lines` })) }
    ));
  }

  // Large static resources — oversized files slow Experience Cloud, LWC, and Visualforce pages
  const largeStaticResources = data.largeStaticResources || [];
  if (largeStaticResources.length > 0) {
    const totalSizeKb = Math.round(largeStaticResources.reduce((sum: number, r: any) => sum + (r.BodyLength || 0), 0) / 1024);
    items.push(createDebtItem('performance', 'medium',
      `${largeStaticResources.length} Static Resource${largeStaticResources.length !== 1 ? 's' : ''} Over 500 KB`,
      `${largeStaticResources.length} static resource${largeStaticResources.length !== 1 ? 's' : ''} exceed 500 KB uncompressed (${totalSizeKb.toLocaleString()} KB total). Oversized JS, CSS, and image resources loaded by Experience Cloud, LWC, or Visualforce pages increase Time to First Byte and First Contentful Paint. They are also subject to Salesforce static resource size limits (50 MB per resource, 250 MB org total).`,
      'Audit each large static resource: compress images (WebP/AVIF), minify and bundle JS/CSS, remove unused vendor libraries, and split large archives. For Experience Cloud, prefer uploading images as CMS content rather than static resources. Use a CDN or external host for very large third-party libraries.',
      { records: largeStaticResources.slice(0, 20).map((r: any) => ({
        name: r.Name,
        detail: `${Math.round(r.BodyLength / 1024)} KB · ${r.ContentType || 'unknown type'}`
      })) }
    ));
  }

  // Objects with both trigger AND record-triggered flow automation (dual automation)
  const objectsWithDualAutomation = data.objectsWithDualAutomation || [];
  if (objectsWithDualAutomation.length > 0) {
    items.push(createDebtItem('performance', 'high',
      `${objectsWithDualAutomation.length} Object${objectsWithDualAutomation.length !== 1 ? 's' : ''} Have Both Apex Triggers and Record-Triggered Flows`,
      `${objectsWithDualAutomation.length} object${objectsWithDualAutomation.length !== 1 ? 's have' : ' has'} both Apex triggers and record-triggered Flows active on the same DML event. Mixed automation on the same object creates execution order complexity — the relative order of Apex and Flow execution is non-deterministic across releases and can cause duplicate processing, conflicting field updates, or unexpected governor limit consumption.`,
      'Consolidate automation: migrate logic from Apex triggers to Flows where possible, or centralize all automation in a single trigger with a handler framework. At minimum, document the intended execution order and add comments to both the trigger and flow. Review for logic conflicts between the two automation paths.',
      { records: objectsWithDualAutomation.slice(0, 20).map((o: any) => ({ name: o.obj, detail: `${o.triggerCount} trigger${o.triggerCount !== 1 ? 's' : ''}, ${o.flowCount} record-triggered flow${o.flowCount !== 1 ? 's' : ''}` })) }
    ));
  }

  // Apex classes scheduled more than once (duplicate scheduled jobs)
  const duplicateScheduledClasses = data.duplicateScheduledClasses || [];
  if (duplicateScheduledClasses.length > 0) {
    items.push(createDebtItem('performance', 'medium',
      `${duplicateScheduledClasses.length} Apex Class${duplicateScheduledClasses.length !== 1 ? 'es' : ''} Scheduled More Than Once`,
      `${duplicateScheduledClasses.length} Apex class${duplicateScheduledClasses.length !== 1 ? 'es have' : ' has'} multiple active scheduled job entries. Duplicate scheduled jobs run the same batch logic multiple times, causing double DML writes, duplicate email sends, report data skew, or double-counting in reporting. This is a common side effect of manual job re-scheduling after deployments.`,
      'Review CronTrigger records for duplicate class names. Abort duplicate jobs in Setup → Apex Jobs. Establish a deployment runbook that aborts existing scheduled jobs before deploying changes, and reschedules exactly once post-deployment.',
      { records: duplicateScheduledClasses.slice(0, 20).map((c: any) => ({ name: c.name, detail: `${c.count} scheduled entries` })) }
    ));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return {
    category: 'Performance',
    score: Math.max(0, maxScore - deductions),
    maxScore,
    percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100),
    items
  };
}

export function assessNotesAttachments(data: NotesAttachmentsData): CategoryScore {
  const items: DebtItem[] = [];

  // ── Legacy Notes ──────────────────────────────────────────────────────────────

  if (data.legacyNoteCount > 0) {
    items.push(createDebtItem('notesAttachments', 'high',
      `${data.legacyNoteCount.toLocaleString()} Legacy Note Records Found`,
      'Classic Note records (the Note object) are a deprecated data format. They are plain-text only, have limited formatting, cannot be searched via the unified Salesforce search, and cannot be managed through the Files & Content governance framework.',
      'Enable Enhanced Notes in Setup → Notes Settings. Migrate legacy Note records to ContentNote using the Salesforce Notes Migration Tool or a bulk data migration. Enhanced Notes support rich text, related records, and standard content permissions.',
      {}
    ));
  }

  // ── Legacy Attachments ────────────────────────────────────────────────────────

  if (data.legacyAttachmentCount > 0) {
    items.push(createDebtItem('notesAttachments', 'high',
      `${data.legacyAttachmentCount.toLocaleString()} Legacy Attachment Records Found`,
      'Classic Attachment records are stored against the parent record directly and bypass the Salesforce Files (ContentDocument/ContentVersion) framework. They lack version control, external sharing controls, content delivery options, and file governance. Salesforce has deprecated the Attachment object and it may be removed in a future release.',
      'Migrate legacy Attachments to Salesforce Files (ContentDocument/ContentVersion/ContentDocumentLink) using the Salesforce Files Migration Utility. After migration, deactivate Attachment upload functionality in your page layouts.',
      {}
    ));
  }

  // ── Enhanced Notes not enabled ────────────────────────────────────────────────

  if (!data.enhancedNotesEnabled && data.legacyNoteCount === 0 && data.contentNoteCount === 0) {
    items.push(createDebtItem('notesAttachments', 'medium',
      'Enhanced Notes Not Enabled',
      'Enhanced Notes (ContentNote) are disabled. Users are limited to plain-text legacy Notes that lack rich-text formatting, file attachments within a note, and integration with the Salesforce Files framework.',
      'Enable Enhanced Notes in Setup → Notes Settings. This enables rich-text note-taking directly on records and stores notes as ContentNote records compatible with the Files framework.',
      {}
    ));
  }

  // ── Orphaned ContentDocuments ─────────────────────────────────────────────────

  if (data.orphanedContentDocumentCount > 0) {
    items.push(createDebtItem('notesAttachments', 'medium',
      `${data.orphanedContentDocumentCount.toLocaleString()} Orphaned ContentDocument Records`,
      'ContentDocument records with no ContentDocumentLink are not linked to any record, library, or user. These files consume org storage, cannot be discovered through standard navigation, and represent a governance gap as their provenance is unknown.',
      'Identify and review orphaned ContentDocuments. Files with no business context should be deleted. Files that belong to records should be re-linked via ContentDocumentLink. Run this audit periodically to prevent storage bloat.',
      {}
    ));
  }

  // ── Large files ───────────────────────────────────────────────────────────────

  if (data.largeFileCount > 0) {
    items.push(createDebtItem('notesAttachments', 'medium',
      `${data.largeFileCount} Files Larger Than 25 MB`,
      'Files over 25 MB slow download performance, consume significant file storage allocation, and can cause timeouts during API-based file retrieval. Salesforce file storage is metered and large files are the primary driver of storage limit consumption.',
      'Review large files and determine if they belong in Salesforce. Consider moving binary assets (videos, large PDFs, datasets) to an external content store (SharePoint, Box, Google Drive) and linking them via Salesforce Files Connect or custom rich text fields.',
      { records: data.largeFiles.map((f: any) => ({ name: f.Title || 'Untitled', detail: `${Math.round((f.ContentSize || 0) / 1048576)} MB` })) }
    ));
  }

  // ── Untitled ContentDocuments ─────────────────────────────────────────────────

  if (data.untitledContentDocumentCount > 0) {
    items.push(createDebtItem('notesAttachments', 'low',
      `${data.untitledContentDocumentCount} Files With No Title`,
      'ContentDocument records without a Title are undiscoverable through search and provide no context for viewers. They indicate files uploaded without proper governance (e.g., from API integrations or data migrations).',
      'Bulk-update untitled ContentDocument records to set meaningful titles. Enforce title entry at the point of upload by reviewing page layout and upload component settings. For files created via API, ensure the integration sets Title on ContentVersion.',
      {}
    ));
  }

  // ── Externally shared files ───────────────────────────────────────────────────

  if (data.externallySharedFileCount > 0) {
    const permanentlyShared = data.permanentlySharedFileCount || 0;
    const permanentDetail = permanentlyShared > 0
      ? ` Of these, ${permanentlyShared} have no expiry date and will remain publicly accessible indefinitely.`
      : '';
    items.push(createDebtItem('notesAttachments', 'high',
      `${data.externallySharedFileCount} Files Shared Externally via Content Delivery`,
      `ContentDistribution records create publicly accessible links to files hosted in Salesforce.${permanentDetail} This is a data exposure risk for any file that contains customer, employee, or confidential business data.`,
      'Audit all active ContentDistribution records. Revoke external sharing for files that no longer need it. Set expiry dates on all active distributions. Establish a governance policy for external file sharing with regular review cycles.',
      {}
    ));
  }

  // ── No content libraries ──────────────────────────────────────────────────────

  if (data.contentWorkspaceCount === 0) {
    items.push(createDebtItem('notesAttachments', 'low',
      'No Salesforce Content Libraries Configured',
      'Content Libraries (ContentWorkspace) provide a governed shared repository for files that need to be accessible across multiple records or users. Without libraries, files are ad-hoc attachments with no reusability or version governance.',
      'Create Content Libraries in Setup → Content → Content Deliveries and Libraries for reusable assets (templates, branding assets, product documentation). Assign appropriate library permissions based on user roles.',
      {}
    ));
  }

  // ── Files permanently shared externally ──────────────────────────────────────
  // Fire only as a fallback when the main external check above didn't fire (external === 0),
  // so the same files aren't double-counted.
  if ((data.permanentlySharedFileCount || 0) > 0 && data.externallySharedFileCount <= 0) {
    items.push(createDebtItem('notesAttachments', 'high',
      `${data.permanentlySharedFileCount} Files Shared Externally With No Expiry Date`,
      'ContentDistribution records with no ExpiryDate create publicly accessible download links that never expire. These files remain publicly accessible indefinitely — even if the associated record is deleted or the sharing was intended to be temporary. This is a data governance and potential data exposure risk.',
      'Immediately audit all ContentDistribution records with no ExpiryDate. Set expiry dates on active distributions or revoke them. Establish a governance policy that mandates expiry dates on all external file shares.',
      {}
    ));
  }

  // ── High file volume by object ────────────────────────────────────────────────
  const highVolumeObjects = (data.topAttachmentObjects || []).filter((o: any) => o.count > 10000);
  if (highVolumeObjects.length > 0) {
    items.push(createDebtItem('notesAttachments', 'medium',
      `${highVolumeObjects.length} Object${highVolumeObjects.length !== 1 ? 's' : ''} with 10,000+ File Attachments`,
      'Objects with extremely high ContentDocumentLink counts indicate uncontrolled file attachment behavior. This drives up Salesforce file storage consumption (billed separately), slows record page load times when the Files related list loads, and complicates data migration or archiving efforts.',
      'Review attachment patterns for high-volume objects. Implement file governance policies (max file size, allowed file types). Consider routing large file volumes to external storage (SharePoint, Box) via Files Connect. Archive or delete files older than your retention policy.',
      { records: highVolumeObjects.map((o: any) => ({ name: o.obj, detail: `${o.count.toLocaleString()} files` })) }
    ));
  }

  // ── Stale files not accessed in 2+ years ─────────────────────────────────────
  if ((data.staleFileCount || 0) > 0) {
    items.push(createDebtItem('notesAttachments', 'low',
      `${data.staleFileCount.toLocaleString()} Files Not Viewed in 2+ Years`,
      'Files with no LastViewedDate activity for over 2 years are likely abandoned. They consume file storage allocation, add noise to file searches, and complicate data migration and archiving.',
      'Establish a file retention policy. Identify stale files with a bulk query and review with record owners. Delete files with no business retention requirement. Archive files required for compliance to a lower-cost storage tier.',
      {}
    ));
  }

  // ── Notes & Attachments by object breakdown ───────────────────────────────────
  if (data.topAttachmentObjects && data.topAttachmentObjects.length > 0) {
    const top5 = data.topAttachmentObjects.slice(0, 5);
    const totalLinked = top5.reduce((s: number, o: any) => s + (o.count || 0), 0);
    if (totalLinked > 5000) {
      items.push(createDebtItem('notesAttachments', 'low',
        `File Distribution Across Objects — Top Objects Identified`,
        `The top ${top5.length} objects account for ${totalLinked.toLocaleString()} file links. Understanding which objects accumulate the most files helps prioritize storage governance and archiving efforts.`,
        'Review file attachment volumes per object. Apply object-specific governance rules: enforce file type restrictions, implement automated archiving for old attachments on closed records, and set storage budgets per object type.',
        { records: top5.map((o: any) => ({ name: o.obj, detail: `${o.count.toLocaleString()} files` })) }
      ));
    }
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  return {
    category: 'Notes & Attachments',
    score: Math.max(0, maxScore - deductions),
    maxScore,
    percentage: Math.round((Math.max(0, maxScore - deductions) / maxScore) * 100),
    items
  };
}

export function assessFlowQuality(data: FlowQualityData): CategoryScore {
  const items: DebtItem[] = [];

  // Active Process Builder flows — legacy automation, Salesforce recommends migrating to record-triggered flows
  if ((data.processBuilderFlows || []).length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'high',
      `${data.processBuilderFlows.length} Active Process Builder Flow${data.processBuilderFlows.length !== 1 ? 's' : ''}`,
      'Process Builder (ProcessType = Workflow) is a legacy automation tool that Salesforce has announced will be retired. Process Builder flows are less performant than record-triggered flows and cannot be combined with other automation in a single transaction boundary.',
      'Migrate all Process Builder flows to record-triggered flows using the Migrate to Flow tool in Setup. Record-triggered flows offer better performance, easier debugging, and long-term platform support.',
      { records: data.processBuilderFlows.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: 'Process Builder — migrate to record-triggered flow' })) }
    ));
  }

  // Database Operations Inside Loops — governor limit risk
  if ((data.flowsWithDmlInLoops || []).length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'high',
      `${data.flowsWithDmlInLoops.length} Flow${data.flowsWithDmlInLoops.length !== 1 ? 's' : ''} with Database Operations Inside Loops`,
      'Flows containing both a Loop element and record operation elements (Get/Create/Update/Delete Records) risk executing one DML or SOQL statement per iteration. Flows processing large data sets will hit governor limits (150 DML / 100 SOQL per transaction).',
      'Move record operations outside loops. Collect data in a collection variable during the loop, then use a single Create/Update/Delete Records element after the loop exits.',
      { records: data.flowsWithDmlInLoops.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `${f.ProcessType || 'Flow'} — loop and DML elements present` })) }
    ));
  }

  // CRUD in System Context Without Sharing — security risk
  if ((data.flowsSystemContextNoSharing || []).length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'high',
      `${data.flowsSystemContextNoSharing.length} Flow${data.flowsSystemContextNoSharing.length !== 1 ? 's' : ''} Running in System Context Without Sharing`,
      'Flows running in System Context Without Sharing bypass record-level security entirely. If user-controlled data influences which records are queried or modified, this can enable privilege escalation.',
      'Change the Run As context to "User" or "System Context With Sharing" wherever possible. Reserve "System Context Without Sharing" for internal automation that never exposes user-controlled values in record filters.',
      { records: data.flowsSystemContextNoSharing.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `${f.ProcessType || 'Flow'} — System Context Without Sharing` })) }
    ));
  }

  // CRUD in System Context With Sharing — worth reviewing
  if ((data.flowsSystemContextWithSharing || []).length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'low',
      `${data.flowsSystemContextWithSharing.length} Flow${data.flowsSystemContextWithSharing.length !== 1 ? 's' : ''} Running in System Context With Sharing`,
      'Flows running in System Context With Sharing respect record visibility but run with elevated system privileges for field access. Review to confirm the elevated context is intentional.',
      'Review each flow to confirm System Context With Sharing is required. Where flows only need user-level access, switch Run As to "User" for least-privilege operation.',
      { records: data.flowsSystemContextWithSharing.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `${f.ProcessType || 'Flow'} — System Context With Sharing` })) }
    ));
  }

  // Obsolete flow version accumulation — org hygiene
  const obsoleteCount = data.obsoleteFlowCount || 0;
  if (obsoleteCount > 50) {
    const severity = obsoleteCount > 300 ? 'medium' : 'low';
    items.push(createDebtItem(
      'flowQuality', severity,
      `${obsoleteCount} Obsolete Flow Versions Accumulating`,
      `Obsolete flow versions are deactivated versions that remain in the org after a new version is activated. ${obsoleteCount} obsolete versions create clutter in Setup, slow down flow searches, and make version history harder to audit.`,
      'Use the Flow Version Management tool or SFDX to delete obsolete flow versions. Keep at most 1–2 prior versions for rollback purposes.',
      { count: obsoleteCount }
    ));
  }

  // Flows last modified by a deactivated user — change control gap
  const flowsModifiedByInactiveUser = (data as any).flowsModifiedByInactiveUser || [];
  if (flowsModifiedByInactiveUser.length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'low',
      `${flowsModifiedByInactiveUser.length} Active Flow${flowsModifiedByInactiveUser.length !== 1 ? 's' : ''} Last Modified by a Deactivated User`,
      `${flowsModifiedByInactiveUser.length} active flow${flowsModifiedByInactiveUser.length !== 1 ? 's were' : ' was'} last modified by a user who is now deactivated. This is a change control gap — there is no active owner who understands the last change made to these flows.`,
      'Assign each flow to an active admin or developer. Review the last modification to confirm the change was intentional and documented.',
      { records: flowsModifiedByInactiveUser.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `Last modified by: ${f.LastModifiedBy?.Name || 'Unknown'} — deactivated` })) }
    ));
  }

  // Multiple active versions of the same flow
  const multipleVersionFlows = (data as any).multipleActiveVersionFlows || [];
  if (multipleVersionFlows.length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'high',
      `${multipleVersionFlows.length} Flow${multipleVersionFlows.length !== 1 ? 's Have' : ' Has'} Multiple Active Versions`,
      'Salesforce normally prevents multiple active versions of the same flow, but API deployments and metadata imports can create this state. Both versions execute simultaneously, causing duplicate record creation, duplicate notifications, or conflicting updates.',
      'Deactivate all but the latest version of each affected flow. Review execution logs to confirm which version was running and whether any duplicate records or actions need to be corrected.',
      { records: multipleVersionFlows.map((f: any) => ({ name: f.name, detail: `${f.count} active versions — should be exactly 1` })) }
    ));
  }

  // Flows with very high element count (>50) — maintainability risk
  const largeFlows = (data as any).largeFlows || [];
  if (largeFlows.length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'medium',
      `${largeFlows.length} Flow${largeFlows.length !== 1 ? 's' : ''} With More Than 50 Elements`,
      'Flows with more than 50 elements are difficult to understand, debug, and maintain. High element counts indicate missing subflow decomposition and are a leading indicator of flows that break during future changes.',
      'Refactor large flows using subflows to extract discrete business processes into reusable, independently testable units. Target no more than 30 elements per flow for maintainability.',
      { records: largeFlows.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `${f.elementCount} elements` })) }
    ));
  }

  // Missing Descriptions on active flows
  if ((data.flowsWithMissingDescriptions || []).length > 0) {
    items.push(createDebtItem(
      'flowQuality', 'low',
      `${data.flowsWithMissingDescriptions.length} Active Flow${data.flowsWithMissingDescriptions.length !== 1 ? 's' : ''} Missing Descriptions`,
      'Flows without descriptions make it difficult to understand their purpose, triggering conditions, and business rules — especially for future admins who did not build them.',
      'Add a description to every flow explaining what it does, when it triggers, and any key business rules it enforces.',
      { records: data.flowsWithMissingDescriptions.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `${f.ProcessType || 'Flow'} — no description` })) }
    ));
  }

  // Flows on very old API versions (< v40 / Summer '17)
  const oldApiVersionFlows = (data as any).oldApiVersionFlows || [];
  if (oldApiVersionFlows.length > 0) {
    items.push(createDebtItem('flowQuality', 'medium',
      `${oldApiVersionFlows.length} Active Flow${oldApiVersionFlows.length !== 1 ? 's' : ''} on Outdated API Versions (Pre-Summer '17)`,
      `${oldApiVersionFlows.length} active flow${oldApiVersionFlows.length !== 1 ? 's run' : ' runs'} on API version 39.0 or earlier (pre-Summer 2017). Very old API versions may use deprecated elements, lack access to newer flow features (before-save triggers, null handling, etc.), and are flagged by Salesforce Health Check as at-risk during future releases. Salesforce may retire support for very old API versions.`,
      'Open each affected flow in Flow Builder and save it under the current API version. Verify flow behavior in a sandbox after version upgrade — some element behaviors change across major API versions.',
      { records: oldApiVersionFlows.slice(0, 30).map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `API v${f.ApiVersion} · ${f.ProcessType || 'Flow'}` })) }
    ));
  }

  // Abandoned flows — flow definitions with no active version
  const abandonedFlows = (data as any).abandonedFlows || [];
  if (abandonedFlows.length > 0) {
    items.push(createDebtItem('flowQuality', 'medium',
      `${abandonedFlows.length} Abandoned Flow${abandonedFlows.length !== 1 ? 's' : ''} — No Active Version`,
      `${abandonedFlows.length} flow definition${abandonedFlows.length !== 1 ? 's have' : ' has'} no active version. These flows were created or previously activated but are now fully deactivated with no active replacement, representing dead automation that clutters the org's flow inventory.`,
      'Review abandoned flows. Delete those that are obsolete. If business logic should be restored, create a new active version.',
      { records: abandonedFlows.slice(0, 50).map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: 'No active version' })) }
    ));
  }

  // Flows not modified in over 2 years (stale)
  const staleFlows = (data as any).staleFlows || [];
  if (staleFlows.length > 0) {
    items.push(createDebtItem('flowQuality', 'low',
      `${staleFlows.length} Active Flow${staleFlows.length !== 1 ? 's' : ''} Not Modified in Over 2 Years`,
      `${staleFlows.length} active flow${staleFlows.length !== 1 ? 's have' : ' has'} not been modified in over two years. Stale flows may reference fields, record types, or picklist values that no longer exist, and may not reflect current business processes. They are also likely to use outdated patterns and deprecated elements.`,
      'Review stale flows with process owners. Confirm each flow is still valid and update it to current standards. Deactivate or delete flows that are no longer relevant to current business processes.',
      { records: staleFlows.slice(0, 30).map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `Last modified: ${f.LastModifiedDate ? new Date(f.LastModifiedDate).toLocaleDateString() : 'unknown'} · ${f.ProcessType || 'Flow'}` })) }
    ));
  }

  // ── Flows approaching 50-version limit ───────────────────────────────────────
  const flowsNearVersionLimit: any[] = (data as any).flowsNearVersionLimit || [];
  const flowsAtCritical = flowsNearVersionLimit.filter((f: any) => (f.versionCount || f.expr0 || 0) >= 45);
  const flowsAtHigh = flowsNearVersionLimit.filter((f: any) => { const v = f.versionCount || f.expr0 || 0; return v >= 37 && v < 45; });
  const flowsAtMedium = flowsNearVersionLimit.filter((f: any) => { const v = f.versionCount || f.expr0 || 0; return v >= 25 && v < 37; });

  const allVersionLimitFlows = [...flowsAtCritical, ...flowsAtHigh, ...flowsAtMedium];
  if (allVersionLimitFlows.length > 0) {
    const vlSeverity = flowsAtCritical.length > 0 ? 'critical' : flowsAtHigh.length > 0 ? 'high' : 'medium';
    items.push(createDebtItem('flowQuality', vlSeverity,
      `${allVersionLimitFlows.length} Flow${allVersionLimitFlows.length !== 1 ? 's' : ''} Approaching 50-Version Limit`,
      'Salesforce enforces a hard limit of 50 versions per flow. Flows approaching this limit will fail to deploy when the ceiling is reached.',
      'Delete obsolete versions in Flow Builder → View All Versions. Keep only the active version and 1–2 prior versions for rollback.',
      { records: allVersionLimitFlows.map((f: any) => ({ name: (f.Definition && f.Definition.MasterLabel) || (f.Definition && f.Definition.DeveloperName) || 'Unknown', detail: `${f.versionCount || f.expr0 || 0} of 50 versions` })) }));
  }

  // ── Paused flow interviews accumulating beyond 30 days ────────────────────────
  const pausedFlowInterviews: any[] = (data as any).pausedFlowInterviews || [];
  const pausedFlowInterviewCount: number = (data as any).pausedFlowInterviewCount || pausedFlowInterviews.length;
  if (pausedFlowInterviewCount >= 1) {
    const piSeverity = pausedFlowInterviewCount >= 50 ? 'high' : pausedFlowInterviewCount >= 11 ? 'medium' : 'low';
    items.push(createDebtItem('flowQuality', piSeverity,
      `${pausedFlowInterviewCount} Flow Interview${pausedFlowInterviewCount !== 1 ? 's' : ''} Paused for Over 30 Days`,
      'Paused flow interviews that sit for over 30 days likely represent abandoned sessions. They consume org storage and may reference stale data.',
      'Review paused interviews via the Paused and Waiting Interviews list view or SOQL on FlowInterview. Resume or delete stale interviews.',
      { records: pausedFlowInterviews.map((i: any) => ({ name: i.Name || i.Id || 'Unknown', detail: i.InterviewOwner && i.InterviewOwner.Name ? `Owner: ${i.InterviewOwner.Name}` : '' })) }));
  }

  // ── Paused flow interviews owned by deactivated users ────────────────────────
  const scheduledFlowsInactiveOwner: any[] = (data as any).scheduledFlowsInactiveOwner || [];
  if (scheduledFlowsInactiveOwner.length > 0) {
    items.push(createDebtItem('flowQuality', 'medium',
      `${scheduledFlowsInactiveOwner.length} Paused Flow Interview${scheduledFlowsInactiveOwner.length !== 1 ? 's' : ''} Owned by Deactivated Users`,
      'Flow interviews owned by deactivated users cannot be resumed by those users. Depending on the flow\'s sharing model, these interviews may be stuck permanently and reference data that is no longer valid.',
      'Reassign or delete paused flow interviews owned by deactivated users. Update the flows to assign ownership to a queue or active user rather than the running user where possible.',
      { records: scheduledFlowsInactiveOwner.map((f: any) => ({ name: f.Name || 'Unnamed Interview', detail: `Owner: ${(f.InterviewOwner && f.InterviewOwner.Name) || 'Unknown'} — deactivated` })) }));
  }

  // ── Record-triggered flows on high-volume objects ─────────────────────────────
  const highVolumeObjectFlows: any[] = (data as any).highVolumeObjectFlows || [];
  if (highVolumeObjectFlows.length > 0) {
    items.push(createDebtItem('flowQuality', 'low',
      `${highVolumeObjectFlows.length} Record-Triggered Flow${highVolumeObjectFlows.length !== 1 ? 's' : ''} on High-Volume Objects`,
      'Record-triggered flows on objects like Task, Event, EmailMessage, and FeedItem can execute thousands of times per day in active orgs. Each execution consumes governor limits and can cause performance degradation or daily async execution limit exhaustion.',
      'Review each flow on high-volume objects. Add entry criteria to limit execution to relevant records only. Consider whether the automation can be moved to a less-frequent trigger object. Monitor Daily Async Apex Executions in Org Limits.',
      { records: highVolumeObjectFlows.map((f: any) => ({ name: f.MasterLabel || f.DeveloperName, detail: `Triggered on: ${f.TriggerObjectOrEventLabel}` })) }));
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Flow Quality',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function assessAura(data: AuraData): CategoryScore {
  const items: DebtItem[] = [];

  function dedup(arr: string[]): string[] {
    const seen: {[k: string]: boolean} = {};
    return arr.filter(s => !seen[s] && (seen[s] = true));
  }

  const bname = (def: any): string =>
    def?.AuraDefinitionBundle?.DeveloperName || def?.AuraDefinitionBundleId || 'unknown';

  function stripLineComments(src: string): string {
    return src.replace(/\/\/[^\n]*/g, '');
  }

  function extractAuraMethod(src: string, methodName: string): string {
    const idx = src.search(new RegExp(methodName + '\\s*:\\s*function\\s*\\('));
    if (idx === -1) return '';
    const open = src.indexOf('{', idx);
    if (open === -1) return '';
    let depth = 1, i = open + 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    return src.slice(open + 1, i - 1);
  }

  function getDestroyHandlerName(markupSrc: string): string | null {
    const m = markupSrc.match(/<aura:handler\s[^>]*name=['"]destroy['"][^>]*action="\{!c\.([a-zA-Z_$][a-zA-Z0-9_$]*)\}"/);
    return m ? m[1] : null;
  }

  const allJs = [...data.controllers, ...data.helpers];
  const markupByBundle: Record<string, any> = {};
  for (const m of data.markups) markupByBundle[m.AuraDefinitionBundleId] = m;

  // ── AU-1: console statements in controllers/helpers (91%) ─────────────────
  const consolePat = /console\.(log|error|warn|debug|info)\s*\(/;
  const consoleBundles = dedup(
    allJs.filter(r => r.Source && consolePat.test(stripLineComments(r.Source))).map(bname)
  );
  if (consoleBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${consoleBundles.length} Aura Controller${consoleBundles.length !== 1 ? 's' : ''}/Helper${consoleBundles.length !== 1 ? 's' : ''} Contain console Statements`,
      'console.log/error/warn calls in production Aura code consume CPU time and expose debugging information in browser consoles.',
      'Remove all console statements from production controllers and helpers. Replace with a custom Logger class gated by a Custom Setting debug flag.',
      { bundles: consoleBundles.slice(0, 50) }));
  }

  // ── AU-2: document.querySelector instead of component.find() (89%) ────────
  const domQueryPat = /document\.(querySelector|querySelectorAll|getElementById|getElementsBy[A-Za-z]+)\s*\(/;
  const domQueryBundles = dedup(
    allJs.filter(r => r.Source && domQueryPat.test(stripLineComments(r.Source))).map(bname)
  );
  if (domQueryBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${domQueryBundles.length} Aura Component${domQueryBundles.length !== 1 ? 's' : ''} Use document.querySelector Instead of component.find()`,
      'Direct document queries bypass Aura\'s component scoping and select the wrong element when multiple component instances exist on a page. This also breaks under Lightning Web Security.',
      'Replace document.querySelector() and document.getElementById() with component.find("aura:id") to stay within the component\'s scoped DOM.',
      { bundles: domQueryBundles.slice(0, 50) }));
  }

  // ── AU-3: eval() in controllers/helpers (90%) ─────────────────────────────
  const evalBundles = dedup(
    allJs.filter(r => r.Source && /\beval\s*\(/.test(stripLineComments(r.Source))).map(bname)
  );
  if (evalBundles.length > 0) {
    items.push(createDebtItem('aura', 'critical',
      `${evalBundles.length} Aura Component${evalBundles.length !== 1 ? 's' : ''} Use eval()`,
      'eval() executes arbitrary strings as code. This is a critical security vulnerability flagged by all static analysis tools and disallowed in strict Content Security Policy environments including Salesforce.',
      'Remove all eval() usage. Replace dynamic code execution with data-driven logic, switch statements, or function maps.',
      { bundles: evalBundles.slice(0, 50) }));
  }

  // ── AU-4: ui: namespace deprecated components (93%) ───────────────────────
  const uiNsBundles = dedup(
    data.markups.filter(r => r.Source && /<ui:/.test(r.Source)).map(bname)
  );
  if (uiNsBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${uiNsBundles.length} Aura Component${uiNsBundles.length !== 1 ? 's' : ''} Use Deprecated ui: Namespace Components`,
      'The ui: namespace (ui:inputText, ui:button, ui:outputText, etc.) was deprecated in Winter \'21 and removed from support. These components no longer receive security patches or updates.',
      'Replace ui: components with their lightning: equivalents (e.g., ui:inputText → lightning:input, ui:button → lightning:button). Migrate high-traffic components first.',
      { bundles: uiNsBundles.slice(0, 50) }));
  }

  // ── AU-5: Server actions called in render/afterRender/rerender lifecycle (88%) ─
  const renderActionBundles: string[] = [];
  for (const r of data.renderers) {
    if (!r.Source) continue;
    const afterBody = extractAuraMethod(r.Source, 'afterRender');
    const rerenderBody = extractAuraMethod(r.Source, 'rerender');
    if (/\$A\.enqueueAction\s*\(/.test(afterBody) || /\$A\.enqueueAction\s*\(/.test(rerenderBody)) {
      renderActionBundles.push(bname(r));
    }
  }
  if (renderActionBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${renderActionBundles.length} Aura Component${renderActionBundles.length !== 1 ? 's' : ''} Call Server Actions in the Render Lifecycle`,
      'Calling $A.enqueueAction() in afterRender or rerender triggers re-renders, which call afterRender again — creating an infinite render loop that degrades page performance and can cause browser hangs.',
      'Move all server action calls to init handlers or explicit user interaction handlers. Never call server actions from afterRender or rerender.',
      { bundles: renderActionBundles.slice(0, 50) }));
  }

  // ── AU-6: Hardcoded org instance URLs (88%) ───────────────────────────────
  const urlPat = /https?:\/\/[a-z0-9\-]+\.(my\.salesforce\.com|force\.com|lightning\.force\.com|visualforce\.com)/i;
  const urlBundles = dedup([...allJs, ...data.markups].filter(r => {
    if (!r.Source) return false;
    return urlPat.test(stripLineComments(r.Source));
  }).map(bname));
  if (urlBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${urlBundles.length} Aura Component${urlBundles.length !== 1 ? 's' : ''} Contain Hardcoded Salesforce Instance URLs`,
      'Hardcoded instance URLs (e.g., yourorg.salesforce.com) break when deployed to sandboxes, scratch orgs, or after org migrations. They are also flagged by AppExchange security review.',
      'Replace hardcoded URLs with $Label.c.BaseUrl, $Site.BaseUrl, or dynamic URL construction using window.location.origin.',
      { bundles: urlBundles.slice(0, 50) }));
  }

  // ── AU-7: aura:unescapedHtml with dynamic binding (87%) ───────────────────
  const unescapedBundles = dedup(
    data.markups.filter(r => r.Source && /<aura:unescapedHtml[^>]+value=["']\{!/.test(r.Source)).map(bname)
  );
  if (unescapedBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${unescapedBundles.length} Aura Component${unescapedBundles.length !== 1 ? 's' : ''} Use aura:unescapedHtml with Dynamic Binding (XSS Risk)`,
      'aura:unescapedHtml renders raw HTML without escaping. When bound to a dynamic component attribute ({!v.someVar}), user-controlled or API-sourced content can inject malicious scripts. This is flagged by AppExchange security review.',
      'Avoid aura:unescapedHtml with dynamic values. If HTML rendering is required, sanitize content server-side or use an allowlist HTML sanitizer before binding.',
      { bundles: unescapedBundles.slice(0, 50) }));
  }

  // ── AU-8: Application events fired instead of Lightning Message Service (87%) ─
  const appEventBundles = dedup(
    allJs.filter(r => r.Source && /\$A\.get\s*\(\s*['"]e\./.test(r.Source)).map(bname)
  );
  if (appEventBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${appEventBundles.length} Aura Component${appEventBundles.length !== 1 ? 's' : ''} Fire Application Events (Use Lightning Message Service Instead)`,
      'Aura application events broadcast to all components in the page and create tight coupling. They do not work across the LWS security boundary during LWC migration. Lightning Message Service (LMS) is the supported cross-component communication mechanism.',
      'Replace $A.get("e.namespace:EventName").fire() patterns with Lightning Message Service publish/subscribe using a MessageChannel.',
      { bundles: appEventBundles.slice(0, 50) }));
  }

  // ── AU-9: component.isValid() missing before component.set() in async callback (84%) ─
  const missingIsValidBundles: string[] = [];
  for (const r of data.controllers) {
    if (!r.Source) continue;
    const src = r.Source;
    const callbackPat = /action\.setCallback\s*\(\s*this\s*,\s*function\s*\([^)]*\)\s*\{/g;
    let m: RegExpExecArray | null;
    let found = false;
    while ((m = callbackPat.exec(src)) !== null) {
      const open = src.indexOf('{', m.index + m[0].length - 1);
      if (open === -1) continue;
      let depth = 1, i = open + 1;
      while (i < src.length && depth > 0) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') depth--;
        i++;
      }
      const body = src.slice(open + 1, i - 1);
      if (body.includes('SUCCESS') && /component\.set\s*\(/.test(body) && !body.includes('isValid')) {
        found = true;
        break;
      }
    }
    if (found) missingIsValidBundles.push(bname(r));
  }
  if (missingIsValidBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${missingIsValidBundles.length} Aura Component${missingIsValidBundles.length !== 1 ? 's' : ''} Missing component.isValid() Before component.set() in Async Callbacks`,
      'If a component is destroyed while an async server action is in-flight, calling component.set() on the destroyed component throws "Invalid component" runtime errors. This is the most common Aura runtime error in enterprise orgs.',
      'Add if (!component.isValid()) return; as the first line of every action.setCallback() function before accessing component attributes.',
      { bundles: missingIsValidBundles.slice(0, 50) }));
  }

  // ── AU-10: setTimeout/setInterval without clearTimeout/clearInterval (87%) ─
  const timerLeakBundles: string[] = [];
  for (const r of allJs) {
    if (!r.Source) continue;
    const src = r.Source;
    if (!/(setTimeout|setInterval)\s*\(/.test(src)) continue;
    const markup = markupByBundle[r.AuraDefinitionBundleId];
    const destroyName = markup ? getDestroyHandlerName(markup.Source || '') : null;
    const destroyBody = destroyName ? extractAuraMethod(src, destroyName) : '';
    const hasCleanup = /(clearTimeout|clearInterval)\s*\(/.test(destroyBody || src);
    if (!hasCleanup) timerLeakBundles.push(bname(r));
  }
  const timerLeakUniq = dedup(timerLeakBundles);
  if (timerLeakUniq.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${timerLeakUniq.length} Aura Component${timerLeakUniq.length !== 1 ? 's' : ''} Use setTimeout/setInterval Without Cleanup in destroy Handler`,
      'Timers registered in Aura controllers or helpers that are not cleared in the destroy handler continue executing after the component is removed from the DOM, causing memory leaks and stale callbacks on destroyed components.',
      'Store the timer ID in a component attribute (component.set("v._timerId", ...)) and call clearTimeout/clearInterval in the destroy event handler.',
      { bundles: timerLeakUniq.slice(0, 50) }));
  }

  // ── AU-11: Missing ERROR callback on $A.enqueueAction (82%) ──────────────
  const noErrorCbBundles = dedup(
    allJs.filter(r => {
      if (!r.Source || !/\$A\.enqueueAction\s*\(/.test(r.Source)) return false;
      return !/'ERROR'/.test(r.Source) && !/"ERROR"/.test(r.Source);
    }).map(bname)
  );
  if (noErrorCbBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${noErrorCbBundles.length} Aura Component${noErrorCbBundles.length !== 1 ? 's' : ''} Make Server Calls Without an ERROR State Callback`,
      'Server actions without an ERROR callback silently swallow server-side exceptions. Users see no feedback when operations fail, and errors are invisible to administrators and monitoring tools.',
      'Add action.setCallback(this, function(response) { /* handle error */ }, "ERROR") after the SUCCESS callback for every $A.enqueueAction() call.',
      { bundles: noErrorCbBundles.slice(0, 50) }));
  }

  // ── AU-12: force: namespace deprecated components (85%) ──────────────────
  const forceNsBundles = dedup(
    data.markups.filter(r => r.Source && /<force:/.test(r.Source)).map(bname)
  );
  if (forceNsBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${forceNsBundles.length} Aura Component${forceNsBundles.length !== 1 ? 's' : ''} Use force: Namespace Components (Deprecated)`,
      'The force: namespace components (force:recordView, force:outputField, force:hasRecordId, etc.) are being deprecated in stages. They receive no new feature development and several have known issues with LWS enforcement.',
      'Replace force: components with their lightning: or @salesforce equivalents. Check Salesforce release notes for the current deprecation status of each component used.',
      { bundles: forceNsBundles.slice(0, 50) }));
  }

  // ── AU-13: window property access — LWS migration blocker (83%) ──────────
  const windowPat = /\bwindow\.(location|navigator|history|screen|performance|localStorage|sessionStorage|document|opener|frames|self|top|parent)\b/;
  const windowBundles = dedup(
    allJs.filter(r => {
      if (!r.Source) return false;
      const cleaned = stripLineComments(r.Source);
      return windowPat.test(cleaned) && !/typeof\s+window/.test(cleaned);
    }).map(bname)
  );
  if (windowBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${windowBundles.length} Aura Component${windowBundles.length !== 1 ? 's' : ''} Access window Properties Directly (LWS Migration Blocker)`,
      'Direct window property access (window.location, window.localStorage, etc.) bypasses Lightning Web Security\'s proxy membrane. These patterns will break when LWS enforcement is applied to Aura components during migration or platform updates.',
      'Replace direct window access with LWS-compatible patterns: use $A.get("$Browser") for browser info, and access properties through the LWS-safe API surface.',
      { bundles: windowBundles.slice(0, 50) }));
  }

  // ── AU-14: aura:waiting / aura:doneWaiting global events (82%) ───────────
  const waitingBundles = dedup(
    data.markups.filter(r => r.Source && /aura:(waiting|doneWaiting)/.test(r.Source)).map(bname)
  );
  if (waitingBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${waitingBundles.length} Aura Component${waitingBundles.length !== 1 ? 's' : ''} Use aura:waiting/aura:doneWaiting for Loading State`,
      'aura:waiting and aura:doneWaiting fire for every server action in the entire application, not just the component\'s own actions. This causes loading spinners to appear for unrelated operations and is a deprecated pattern.',
      'Replace with component-level loading flags: set a boolean attribute (v.isLoading) to true before enqueueAction and false in the action callback. Use lightning:spinner bound to that attribute.',
      { bundles: waitingBundles.slice(0, 50) }));
  }

  // ── AU-15: Nested aura:iteration (85%) ───────────────────────────────────
  const nestedIterBundles = dedup(
    data.markups.filter(r => r.Source && /<aura:iteration[^>]*>[\s\S]{0,3000}?<aura:iteration/.test(r.Source)).map(bname)
  );
  if (nestedIterBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${nestedIterBundles.length} Aura Component${nestedIterBundles.length !== 1 ? 's' : ''} Have Nested aura:iteration (O(n²) Render Cost)`,
      'Nested aura:iteration creates O(n²) component instances at render time. For a 10-row outer list with 10 inner items each, Aura creates 110 component instances. This is a leading cause of slow page load in data-heavy Aura pages.',
      'Flatten nested data structures before rendering. Use a single aura:iteration with pre-computed row data. Consider pagination or virtual scrolling for large datasets.',
      { bundles: nestedIterBundles.slice(0, 50) }));
  }

  // ── AU-16: $A.enqueueAction in loops — governor limit risk (83%) ─────────
  const enqueueLoopBundles: string[] = [];
  for (const r of allJs) {
    if (!r.Source) continue;
    const src = r.Source;
    if (!/\$A\.enqueueAction\s*\(/.test(src)) continue;
    if (/(debounce|throttle)/.test(src)) continue;
    const loopPat = /(for\s*\(|while\s*\(|\.forEach\s*\(|\.map\s*\()/g;
    let m: RegExpExecArray | null;
    while ((m = loopPat.exec(src)) !== null) {
      const snippet = src.slice(m.index, Math.min(m.index + 600, src.length));
      if (/\$A\.enqueueAction\s*\(/.test(snippet)) {
        enqueueLoopBundles.push(bname(r));
        break;
      }
    }
  }
  const enqueueLoopUniq = dedup(enqueueLoopBundles);
  if (enqueueLoopUniq.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${enqueueLoopUniq.length} Aura Component${enqueueLoopUniq.length !== 1 ? 's' : ''} Call $A.enqueueAction Inside Loops`,
      'Each $A.enqueueAction() call is a server round-trip. Calling it inside a loop creates one server request per iteration, exhausting the 10-concurrent-request Aura limit and generating unnecessary network load.',
      'Move server data fetching outside loops. Collect all needed IDs first, then make a single server call with a collection parameter. Use batch Apex or aggregate queries on the server side.',
      { bundles: enqueueLoopUniq.slice(0, 50) }));
  }

  // ── AU-17: component.find() in loops (80%) ────────────────────────────────
  const findLoopBundles: string[] = [];
  for (const r of allJs) {
    if (!r.Source || !/component\.find\s*\(/.test(r.Source)) continue;
    const src = r.Source;
    const loopPat = /(for\s*\(|while\s*\(|\.forEach\s*\()/g;
    let m: RegExpExecArray | null;
    while ((m = loopPat.exec(src)) !== null) {
      const snippet = src.slice(m.index, Math.min(m.index + 400, src.length));
      if (/component\.find\s*\(/.test(snippet)) {
        findLoopBundles.push(bname(r));
        break;
      }
    }
  }
  const findLoopUniq = dedup(findLoopBundles);
  if (findLoopUniq.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${findLoopUniq.length} Aura Component${findLoopUniq.length !== 1 ? 's' : ''} Call component.find() Inside Loops`,
      'component.find() traverses the component tree on every call. Calling it inside a loop multiplies the traversal cost by the number of iterations and is a common cause of slow UI interactions in Aura components.',
      'Cache the component.find() result in a local variable before the loop and reuse it within each iteration.',
      { bundles: findLoopUniq.slice(0, 50) }));
  }

  // ── AU-18: RENDERER DOM manipulation without unrender cleanup (80%) ───────
  const rendererLeakBundles: string[] = [];
  for (const r of data.renderers) {
    if (!r.Source) continue;
    const src = r.Source;
    const afterBody = extractAuraMethod(src, 'afterRender');
    const rerenderBody = extractAuraMethod(src, 'rerender');
    const hasDomMutation = /(appendChild|innerHTML|createElement|insertBefore)\s*\(/.test(afterBody + rerenderBody);
    if (!hasDomMutation) continue;
    const unrenderBody = extractAuraMethod(src, 'unrender');
    const hasCleanup = /(removeChild|innerHTML\s*=\s*['"]|remove\s*\(\)|parentNode\.removeChild)/.test(unrenderBody);
    if (!hasCleanup) rendererLeakBundles.push(bname(r));
  }
  if (rendererLeakBundles.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${rendererLeakBundles.length} Aura Component${rendererLeakBundles.length !== 1 ? 's' : ''} Have RENDERER DOM Mutations Without unrender Cleanup`,
      'Custom RENDERER files that append or mutate DOM in afterRender/rerender without corresponding cleanup in unrender create DOM nodes that persist after the component is destroyed, causing memory accumulation over the session lifetime.',
      'Add an unrender method to every RENDERER that does DOM mutation. Call component.superUnrender() and explicitly remove all appended DOM nodes using removeChild() or element.remove().',
      { bundles: rendererLeakBundles.slice(0, 50) }));
  }

  // ── AU-19: postMessage without origin check (84%) ─────────────────────────
  const postMsgBundles: string[] = [];
  for (const r of allJs) {
    if (!r.Source || !/addEventListener\s*\(\s*['"]message['"]/.test(r.Source)) continue;
    const src = r.Source;
    const msgIdx = src.search(/addEventListener\s*\(\s*['"]message['"]/);
    const open = src.indexOf('{', msgIdx);
    if (open === -1) { postMsgBundles.push(bname(r)); continue; }
    let depth = 1, i = open + 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    const body = src.slice(open + 1, i - 1);
    if (!/(event|e)\.(origin|source)/.test(body) && !/trustedOrigins|ALLOWED_ORIGINS|allowedOrigins/.test(body)) {
      postMsgBundles.push(bname(r));
    }
  }
  const postMsgUniq = dedup(postMsgBundles);
  if (postMsgUniq.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${postMsgUniq.length} Aura Component${postMsgUniq.length !== 1 ? 's' : ''} Listen to window postMessage Without Origin Validation`,
      'message event handlers that do not verify event.origin accept messages from any domain, enabling cross-site scripting attacks from malicious iframes or windows.',
      'Add if (event.origin !== window.location.origin) return; as the first line of every postMessage handler. Maintain an explicit allowlist of trusted origins.',
      { bundles: postMsgUniq.slice(0, 50) }));
  }

  // ── AU-20: Application event handler registered without removal (81%) ─────
  const handlerLeakBundles: string[] = [];
  for (const r of data.controllers) {
    if (!r.Source) continue;
    const src = r.Source;
    if (!/\$A\.eventService\.(addHandler|on)\s*\(/.test(src) && !/component\.addEventHandler\s*\(/.test(src)) continue;
    const markup = markupByBundle[r.AuraDefinitionBundleId];
    const destroyName = markup ? getDestroyHandlerName(markup.Source || '') : null;
    const destroyBody = destroyName ? extractAuraMethod(src, destroyName) : '';
    if (!/(removeHandler|off)\s*\(/.test(destroyBody || '')) {
      handlerLeakBundles.push(bname(r));
    }
  }
  const handlerLeakUniq = dedup(handlerLeakBundles);
  if (handlerLeakUniq.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${handlerLeakUniq.length} Aura Component${handlerLeakUniq.length !== 1 ? 's' : ''} Register Application Event Handlers Without Removing Them in destroy`,
      '$A.eventService.addHandler() registrations that are not removed in the destroy event handler accumulate across component re-renders, causing the same handler to fire multiple times and preventing garbage collection of the component.',
      'Store the handler reference returned by addHandler() and call $A.eventService.removeHandler() with the same reference in the component\'s destroy event handler.',
      { bundles: handlerLeakUniq.slice(0, 50) }));
  }

  // ── AU-21: $A.createComponent() dynamic creation (80%) ───────────────────
  const createCompBundles = dedup(
    allJs.filter(r => r.Source && /\$A\.createComponent\s*\(/.test(r.Source)).map(bname)
  );
  if (createCompBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${createCompBundles.length} Aura Component${createCompBundles.length !== 1 ? 's' : ''} Use $A.createComponent() for Dynamic Component Creation`,
      '$A.createComponent() is the most expensive Aura API call — it instantiates a full component descriptor, fetches component definitions from the server if not cached, and runs the entire component lifecycle. Repeated calls without pooling cause significant performance degradation.',
      'Cache dynamically created components. Use component attribute bindings with aura:if for conditional rendering instead of imperative creation. For lists, use aura:iteration instead of programmatic creation.',
      { bundles: createCompBundles.slice(0, 50) }));
  }

  // ── AU-22: Dead aura:registerEvent — defined but never fired (77%) ────────
  const deadEventBundles: string[] = [];
  const allJsSrc = allJs.map(r => r.Source || '').join('\n');
  for (const m of data.markups) {
    if (!m.Source) continue;
    const regPat = /aura:registerEvent[^>]+name=["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = regPat.exec(m.Source)) !== null) {
      const evtName = match[1];
      if (!new RegExp(`getEvent\\s*\\(\\s*['"]${evtName}['"]`).test(allJsSrc)) {
        deadEventBundles.push(bname(m));
        break;
      }
    }
  }
  if (deadEventBundles.length > 0) {
    items.push(createDebtItem('aura', 'low',
      `${deadEventBundles.length} Aura Component${deadEventBundles.length !== 1 ? 's' : ''} Have aura:registerEvent Definitions That Are Never Fired`,
      'Components that declare aura:registerEvent but never call component.getEvent().fire() carry dead event declarations. These increase the component definition payload, mislead developers about component contracts, and add unnecessary maintenance overhead.',
      'Remove unused aura:registerEvent declarations. If the event was intentional but not yet implemented, add a TODO comment to the markup referencing the planned implementation.',
      { bundles: deadEventBundles.slice(0, 50) }));
  }

  // ── AU-23: XHR/fetch without abort in destroy (78%) ──────────────────────
  const xhrLeakBundles: string[] = [];
  for (const r of allJs) {
    if (!r.Source) continue;
    const src = r.Source;
    const hasXhr = /new XMLHttpRequest\s*\(/.test(src);
    const hasFetch = /\bfetch\s*\(/.test(src);
    if (!hasXhr && !hasFetch) continue;
    if (!/(\.abort\s*\(\)|AbortController|AbortSignal)/.test(src)) {
      xhrLeakBundles.push(bname(r));
    }
  }
  const xhrLeakUniq = dedup(xhrLeakBundles);
  if (xhrLeakUniq.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${xhrLeakUniq.length} Aura Component${xhrLeakUniq.length !== 1 ? 's' : ''} Use fetch/XHR Without Abort Cleanup`,
      'In-flight XHR or fetch requests that are not aborted in the destroy handler continue executing after the component is removed, triggering callbacks on a destroyed component and causing memory leaks.',
      'Use AbortController to cancel fetch requests in the destroy handler. For XHR, store the request reference and call .abort() in the destroy handler.',
      { bundles: xhrLeakUniq.slice(0, 50) }));
  }

  // ── AU-24: force:refreshView fired from high-frequency event handlers (79%) ─
  const refreshViewBundles: string[] = [];
  const highFreqEvents = /on(Change|KeyPress|KeyUp|KeyDown|Input|MouseMove|Scroll)\s*=/i;
  for (const m of data.markups) {
    if (!m.Source || !highFreqEvents.test(m.Source)) continue;
    const bundleCtrl = data.controllers.find(c => c.AuraDefinitionBundleId === m.AuraDefinitionBundleId);
    const bundleHelper = data.helpers.find(h => h.AuraDefinitionBundleId === m.AuraDefinitionBundleId);
    const jsSrc = (bundleCtrl?.Source || '') + (bundleHelper?.Source || '');
    if (/force:refreshView/.test(jsSrc)) {
      refreshViewBundles.push(bname(m));
    }
  }
  if (refreshViewBundles.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${refreshViewBundles.length} Aura Component${refreshViewBundles.length !== 1 ? 's' : ''} Fire force:refreshView from High-Frequency Event Handlers`,
      'force:refreshView triggers a full component tree re-render. Firing it from onChange, onKeyPress, onKeyUp, or onInput handlers can re-render the entire page on every keystroke or value change, causing severe UI performance degradation.',
      'Debounce the event handler using a setTimeout pattern and only fire force:refreshView after the user stops interacting (e.g., 300ms after the last keystroke). Better: update only the specific component attributes that changed instead of refreshing the entire view.',
      { bundles: refreshViewBundles.slice(0, 50) }));
  }

  // ── AU-25: $A.storageService without error handling (75%) ─────────────────
  const storageBundles = dedup(
    allJs.filter(r => {
      if (!r.Source || !/\$A\.storageService/.test(r.Source)) return false;
      return !/(\.catch\s*\(|\.then\s*\([^)]*,)/.test(r.Source);
    }).map(bname)
  );
  if (storageBundles.length > 0) {
    items.push(createDebtItem('aura', 'low',
      `${storageBundles.length} Aura Component${storageBundles.length !== 1 ? 's' : ''} Use $A.storageService Without Error Handling`,
      '$A.storageService operations (put, get, getAll) are asynchronous and can fail due to storage quota exceeded, browser restrictions, or private browsing mode. Unhandled storage failures are invisible to users and developers.',
      'Chain .catch() handlers on all $A.storageService Promise calls. Log storage failures and implement graceful degradation (fall back to server fetch if cache read fails).',
      { bundles: storageBundles.slice(0, 50) }));
  }

  // ── Guest access / @AuraEnabled sharing checks ───────────────────────────────

  const apexAuraEnabledClasses: any[] = (data as any).apexAuraEnabledClasses || [];
  const guestAccessibleSiteCount: number = (data as any).guestAccessibleSiteCount ?? 0;

  // Helper: extract the outer class sharing keyword from an Apex class body
  function getOuterClassSharing(body: string): 'with sharing' | 'without sharing' | 'inherited sharing' | 'none' {
    const match = body.match(/\b(?:public|global|private)\s+(?:(with\s+sharing|without\s+sharing|inherited\s+sharing)\s+)?(?:virtual\s+|abstract\s+)?class\b/i);
    if (!match) return 'none';
    if (!match[1]) return 'none';
    return match[1].toLowerCase().replace(/\s+/g, ' ') as any;
  }

  // AURA-SEC-1: @AuraEnabled methods on `without sharing` classes
  const withoutSharingAuraClasses = apexAuraEnabledClasses.filter(
    (cls: any) => cls.Body && getOuterClassSharing(cls.Body) === 'without sharing'
  );
  if (withoutSharingAuraClasses.length > 0) {
    items.push(createDebtItem('aura', 'high',
      `${withoutSharingAuraClasses.length} Apex Class${withoutSharingAuraClasses.length !== 1 ? 'es' : ''} With @AuraEnabled Methods Declared "without sharing"`,
      'Apex classes explicitly declared "without sharing" ignore record-level security entirely. @AuraEnabled methods on these classes can return records that the calling user — including a guest user on an Experience Cloud site — should not have access to.',
      'Add "with sharing" to these Apex classes or switch to "inherited sharing" and ensure the calling context enforces sharing. Audit each @AuraEnabled method to confirm it only returns data the user is authorised to see.',
      { records: withoutSharingAuraClasses.map((c: any) => ({ name: c.Name, detail: 'without sharing — @AuraEnabled methods bypass record-level security' })) }
    ));
  }

  // AURA-SEC-2: @AuraEnabled methods on classes with no sharing keyword (implicit without sharing)
  const noSharingAuraClasses = apexAuraEnabledClasses.filter(
    (cls: any) => cls.Body && getOuterClassSharing(cls.Body) === 'none'
  );
  if (noSharingAuraClasses.length > 0) {
    items.push(createDebtItem('aura', 'medium',
      `${noSharingAuraClasses.length} Apex Class${noSharingAuraClasses.length !== 1 ? 'es' : ''} With @AuraEnabled Methods and No Sharing Keyword Declared`,
      'Apex classes with no sharing keyword behave as "without sharing" by default — record-level security is not enforced. This is a common source of unintended data exposure in Lightning components and Experience Cloud pages.',
      'Add an explicit "with sharing" or "inherited sharing" declaration to each class. "inherited sharing" is the safest choice for utility classes as it enforces the sharing context of the caller.',
      { records: noSharingAuraClasses.map((c: any) => ({ name: c.Name, detail: 'No sharing keyword — defaults to without sharing behaviour' })) }
    ));
  }

  // AURA-SEC-3: Aura components marked access="global" with active guest-accessible sites
  if (guestAccessibleSiteCount > 0) {
    const globalAuraMarkups = (data.markups || []).filter(
      (m: any) => m.Source && /\baccess\s*=\s*["']global["']/i.test(m.Source)
    );
    if (globalAuraMarkups.length > 0) {
      items.push(createDebtItem('aura', 'medium',
        `${globalAuraMarkups.length} Aura Component${globalAuraMarkups.length !== 1 ? 's' : ''} Marked access="global" on Org With Guest-Accessible Experience Cloud Sites`,
        `Components with access="global" are eligible for use in Experience Builder and can be placed on pages accessible to guest (unauthenticated) users. This org has ${guestAccessibleSiteCount} active site${guestAccessibleSiteCount !== 1 ? 's' : ''} with guest access enabled. Any of these components placed on those pages will execute — including their Apex controller calls — in the guest user context.`,
        'Review each access="global" Aura component. Confirm whether it is used on a guest-accessible page. For components that are, verify that all backing @AuraEnabled Apex methods enforce sharing and do not expose sensitive data to unauthenticated users. If a component should not be guest-accessible, change access to "public" or "private".',
        { records: globalAuraMarkups.map((m: any) => ({ name: bname(m), detail: 'access="global" — eligible for guest-accessible Experience Cloud pages' })) }
      ));
    }
  }

  const maxScore = 100;
  const deductions = items.reduce((sum, item) => sum + SEVERITY_WEIGHTS[item.severity], 0);
  const score = Math.max(0, maxScore - deductions);

  return {
    category: 'Aura Components',
    score,
    maxScore,
    percentage: Math.round((score / maxScore) * 100),
    items
  };
}

export function calculateOverallScore(categories: CategoryScore[]): AssessmentResult {
  const totalScore = categories.reduce((sum, cat) => sum + cat.score, 0);
  const totalMax = categories.reduce((sum, cat) => sum + cat.maxScore, 0);

  return {
    overallScore: totalScore,
    overallPercentage: Math.round((totalScore / totalMax) * 100),
    categories,
    timestamp: new Date().toISOString()
  };
}
