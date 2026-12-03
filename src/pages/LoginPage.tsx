import React, { useState, useEffect } from 'react';

const STORAGE_KEY = 'sf_tda_credentials';

type Severity = 'critical' | 'high' | 'medium' | 'low';

interface CheckItem {
  title: string;
  severity: Severity;
}

const CATEGORY_CHECKS: Record<string, CheckItem[]> = {
  'Configuration': [
    { title: 'Active Workflow Rules', severity: 'high' },
    { title: 'Active Automation Components — Review for Overlap', severity: 'medium' },
    { title: 'Active Validation Rules (>50)', severity: 'medium' },
    { title: 'Validation Rules Without Descriptions', severity: 'low' },
    { title: 'Validation Rules With No Error Message', severity: 'medium' },
    { title: 'Classic Approval Processes Still Active', severity: 'medium' },
    { title: 'Flows Using Legacy Einstein for Flow Actions', severity: 'low' },
    { title: 'Web-to-Case Enabled Without CAPTCHA', severity: 'high' },
    { title: 'Active Case Auto-Response Rules', severity: 'low' },
    { title: 's-Controls Still Active — Deprecated Technology', severity: 'critical' },
    { title: 'Pending Approval Process Instances Awaiting Decision', severity: 'medium' },
    { title: 'No Login Flows Configured', severity: 'low' },
    { title: 'JavaScript Buttons or Custom Links — Broken in Lightning Experience', severity: 'high' },
    { title: 'Feed Tracking Enabled on Objects — Review Scope', severity: 'medium' },
    { title: 'Custom Labels Without Descriptions', severity: 'low' },
    { title: 'Email Deliverability Not Set to "All Email" — Emails Not Sending', severity: 'high' },
    { title: 'Outbound Change Set in Open State', severity: 'low' },
    { title: 'DKIM Email Signing Not Configured', severity: 'medium' },
    { title: 'Inactive Validation Rules', severity: 'low' },
    { title: 'Inactive Workflow Rules', severity: 'low' },
    { title: 'Inactive Assignment Rules', severity: 'low' },
    { title: 'Inactive Approval Processes', severity: 'low' },
    { title: 'Validation Rule Formulas Approaching 3,900-Character Compiled Limit', severity: 'medium' },
  ],
  'Code Quality': [
    { title: 'Triggers with Business Logic', severity: 'high' },
    { title: 'Components on Outdated API Versions', severity: 'medium' },
    { title: 'Classes with SOQL in Loops', severity: 'critical' },
    { title: 'Classes with Hardcoded IDs', severity: 'high' },
    { title: 'Classes with Empty catch Blocks', severity: 'high' },
    { title: 'Classes with DML Operations in Loops', severity: 'critical' },
    { title: 'Classes Use Schema.getGlobalDescribe()', severity: 'medium' },
    { title: 'Apex Classes Without a Sharing Declaration', severity: 'high' },
    { title: 'Classes Use System.setPassword()', severity: 'critical' },
    { title: 'Classes Access UserInfo.getSessionId()', severity: 'high' },
    { title: 'Apex Classes May Use Legacy SOAP login()', severity: 'medium' },
    { title: 'Apex Classes Reference Hardcoded Login URLs', severity: 'high' },
    { title: 'Classes May Have SOQL Injection Vulnerabilities', severity: 'critical' },
    { title: '@future(callout=true) Methods Also Perform DML', severity: 'medium' },
    { title: 'Classes Use Weak Cryptographic Algorithms (MD5/SHA-1)', severity: 'high' },
    { title: 'Test Classes Use @IsTest(SeeAllData=true)', severity: 'high' },
    { title: 'Test Classes Have No Assert Statements', severity: 'high' },
    { title: 'Test Classes Missing Test.startTest() / Test.stopTest()', severity: 'medium' },
    { title: 'Test Classes Insert Data Without @TestSetup', severity: 'low' },
    { title: 'Apex Classes Use global Access Modifier', severity: 'high' },
    { title: 'Queueable Classes Without a Finalizer', severity: 'medium' },
    { title: 'Apex Classes Use @future Annotation', severity: 'medium' },
    { title: 'DML Operations in Apex Constructors', severity: 'high' },
    { title: 'addError() Called with escape=false (XSS Risk)', severity: 'high' },
    { title: 'Insecure HTTP Callout Endpoints', severity: 'high' },
    { title: 'System.debug Statements in Production Code', severity: 'medium' },
    { title: 'SOQL Queries Without WHERE or LIMIT', severity: 'high' },
    { title: 'Hardwired IVs or Keys in Crypto Calls (PMD: ApexBadCrypto)', severity: 'critical' },
    { title: 'Database.executeAnonymous() Usage — Arbitrary Code Execution (PMD: ApexDangerousMethods)', severity: 'critical' },
    { title: 'PageReference from User-Controlled Input — Open Redirect (PMD: ApexOpenRedirect)', severity: 'critical' },
    { title: 'Hardcoded Authorization Headers — Use Named Credentials (PMD: ApexSuggestUsingNamedCred)', severity: 'high' },
    { title: 'URL Parameters Used Without Escaping — XSS Risk (PMD: ApexXSSFromURLParam)', severity: 'high' },
    { title: '@AuraEnabled Properties with Inaccessible Getters (PMD: InaccessibleAuraEnabledGetter)', severity: 'high' },
    { title: 'equals() Without hashCode() or Vice Versa — Broken Map/Set Contract (PMD: OverrideBothEqualsAndHashcode)', severity: 'high' },
    { title: 'Class Names Shadow Built-In Apex Types (PMD: TypeShadowsBuiltInNamespace)', severity: 'high' },
    { title: 'SOQL LIMIT 1 Result Without Null Check — NullPointerException Risk (Graph Engine)', severity: 'high' },
    { title: 'SOQL Bind Variables Without Null Checks — Full Table Scan Risk (Graph Engine)', severity: 'high' },
    { title: 'Multiple Mass Schema Lookups in Same Class (Graph Engine: AvoidMultipleMassSchemaLookups)', severity: 'high' },
    { title: 'Methods with 6+ Parameters — Use Wrapper Objects (PMD: ExcessiveParameterList)', severity: 'medium' },
    { title: 'If Statements Nested 4+ Levels Deep (PMD: AvoidDeeplyNestedIfStmts)', severity: 'medium' },
    { title: 'Abstract Classes or Interfaces Without Concrete Implementation (Graph Engine: UnimplementedType)', severity: 'medium' },
    { title: 'Production Classes Use System.runAs()', severity: 'critical' },
    { title: 'Schedulable Class Without Try/Catch in execute()', severity: 'high' },
    { title: 'Classes Use @TestVisible Annotation', severity: 'low' },
    { title: 'Apex Classes Use JSON.deserializeUntyped()', severity: 'medium' },
    { title: 'Apex Classes Use Type.forName() — Dynamic Class Instantiation', severity: 'medium' },
    { title: 'Inactive Apex Triggers', severity: 'medium' },
    { title: 'Inactive Apex Classes', severity: 'medium' },
    { title: 'Failed Async Apex Jobs in Last 7 Days', severity: 'low' },
    { title: 'Async Apex Jobs Stuck in Queue for Over 24 Hours', severity: 'medium' },
    { title: 'Active Debug Trace Flags on Production Users', severity: 'medium' },
    { title: 'Apex Classes Use Oversized Batch Scope (> 200)', severity: 'medium' },
    { title: 'Apex Classes Concatenate Strings Inside Loops', severity: 'medium' },
    { title: 'Apex Classes Have Static Collections That Accumulate Across Invocations', severity: 'high' },
    { title: 'Apex Classes Over 1,000 Lines', severity: 'low' },
    { title: '@InvocableMethod Classes With No Apex Callers', severity: 'low' },
    { title: 'Apex Classes With No References in Other Classes', severity: 'low' },
  ],
  'Data Model': [
    { title: 'Custom Objects Without Descriptions', severity: 'low' },
    { title: 'Custom Fields Lack Descriptions (>50%)', severity: 'medium' },
    { title: 'Objects with 100+ Custom Fields', severity: 'high' },
    { title: 'Objects Above 80% Custom Field Limit', severity: 'medium' },
    { title: 'Custom Object Count (>200)', severity: 'medium' },
    { title: 'Lookup Field With Cascade Delete Enabled', severity: 'high' },
    { title: 'Object With Large Data Volumes (500k+ Records)', severity: 'high' },
    { title: 'Formula Fields Approaching 3,900-Character Compiled Limit', severity: 'medium' },
    { title: 'Objects With 50+ Custom Fields', severity: 'low' },
    { title: 'Custom Fields With Low Adoption (>95% Null Rate)', severity: 'low' },
  ],
  'Service Cloud': [
    { title: 'Excessive Case Record Types (>10)', severity: 'medium' },
    { title: 'Inactive Case Record Types', severity: 'low' },
    { title: 'Excessive Queues Configured (>50)', severity: 'medium' },
    { title: 'Case Assignment Rules — Legacy', severity: 'medium' },
    { title: 'Escalation Rules — Legacy', severity: 'low' },
    { title: 'Unverified Organization-Wide Email Addresses', severity: 'high' },
    { title: 'Routing Configurations Use Legacy Tab-Based Capacity', severity: 'critical' },
    { title: 'Routing Configurations Have No Push Timeout', severity: 'high' },
    { title: 'No Skills-Based Routing — Availability-Only', severity: 'medium' },
    { title: 'Presence Configurations Have No Capacity Limit', severity: 'high' },
    { title: 'No Presence Configurations Defined', severity: 'medium' },
    { title: 'Knowledge Enabled but No Published Articles', severity: 'medium' },
    { title: 'Draft Knowledge Articles Stalled 180+ Days', severity: 'medium' },
    { title: 'Published Articles Not Updated in 12+ Months', severity: 'high' },
    { title: 'No Data Category Groups Configured', severity: 'high' },
    { title: 'Published Articles Have No Data Category', severity: 'high' },
    { title: 'Published Articles Have No Validation Status', severity: 'medium' },
    { title: 'Entitlement Processes Have No Business Hours', severity: 'critical' },
    { title: 'Entitlement Processes Have No Milestone Actions', severity: 'critical' },
    { title: 'Open Cases With Entitlement but No SLA Start Date', severity: 'high' },
    { title: 'Service Contracts Have No Linked Entitlements', severity: 'high' },
    { title: 'Email-to-Case Routing Addresses Without TLS', severity: 'critical' },
    { title: 'Email-to-Case Routing Addresses Have No Default Owner', severity: 'high' },
    { title: 'Email-to-Case Threading Not Enabled', severity: 'high' },
    { title: 'Inbound Emails Creating New Cases Instead of Threading', severity: 'high' },
    { title: 'Email Service Addresses Accept Emails from Any Sender', severity: 'medium' },
    { title: 'Live Chat Buttons Not Routed Through Omni-Channel', severity: 'critical' },
    { title: 'Active Legacy Live Agent Deployments Without Embedded Service', severity: 'critical' },
    { title: 'Legacy Live Chat Active but MIAW Not Adopted', severity: 'high' },
    { title: 'Live Chat Buttons Point to Empty or Deleted Queues', severity: 'high' },
    { title: 'No Lightning Service Console App Configured', severity: 'critical' },
    { title: 'No Active Macros Configured', severity: 'high' },
    { title: 'No Einstein Next Best Action Strategies', severity: 'high' },
    { title: 'Call Center Configured but No Softphone Layout', severity: 'medium' },
    { title: 'Messaging Channels Without OPTOUT Keyword (TCPA/GDPR)', severity: 'high' },
    { title: 'Open Cases With Active SLA Milestone Violations', severity: 'critical' },
    { title: 'Open Escalated Cases With No Activity in 3+ Days', severity: 'critical' },
    { title: 'Open Cases Not Modified in 7+ Days', severity: 'high' },
    { title: 'High Zero-Touch Case Close Rate (No Activity Documented)', severity: 'high' },
    { title: 'Entitlements Past End Date Still Marked Active', severity: 'high' },
    { title: 'Open Cases Linked to Expired Entitlements', severity: 'critical' },
    { title: 'No Active Quick Texts Configured', severity: 'medium' },
    { title: 'Quick Texts Not Updated in 12+ Months', severity: 'low' },
    { title: 'Callback Requests Unresolved After 24+ Hours', severity: 'high' },
    { title: 'Messaging Sessions With No Agent Response', severity: 'high' },
    { title: 'Completed Chat Transcripts With No Linked Case', severity: 'medium' },
    { title: 'Inbound Social Posts With No Linked Case', severity: 'high' },
    { title: 'No Case Team Templates Configured', severity: 'low' },
    { title: 'Active Entitlements Never Linked to Any Case', severity: 'medium' },
    { title: 'Cases Linked to Multiple Entitlements', severity: 'medium' },
    { title: 'Business Hours Records With No Holiday Exceptions', severity: 'medium' },
    { title: 'Entitlement Milestones With 5-Minute or Less Target Time', severity: 'high' },
    { title: 'Entitlement Processes With Duplicate Milestone Target Times', severity: 'high' },
    { title: 'Articles Visible in Legacy Self-Service Portal Channel', severity: 'low' },
    { title: 'Knowledge Search Not Optimized (No Promoted Terms/Synonyms)', severity: 'medium' },
    { title: 'Duplicate Published Article Titles', severity: 'medium' },
    { title: 'Published Articles Have No Summary', severity: 'low' },
    { title: 'No Knowledge Articles Attached to Any Case', severity: 'medium' },
    { title: 'Open Cases With No Contact and No Account', severity: 'high' },
    { title: 'Open Cases With No Priority Set', severity: 'medium' },
    { title: 'Open Cases With No Origin (Unknown Channel)', severity: 'medium' },
    { title: 'Open Cases Older Than 90 Days', severity: 'high' },
    { title: 'Open Cases With No Description', severity: 'low' },
    { title: 'Open Cases Owned by Individual Users (Not Queues)', severity: 'medium' },
    { title: 'Open Incidents With No Related Items', severity: 'medium' },
    { title: 'Open Swarms With No Activity in 14+ Days', severity: 'low' },
    { title: 'Open Work Orders With No Case and No Asset', severity: 'medium' },
    { title: 'Active CSAT Surveys With No Survey Responses', severity: 'medium' },
    { title: 'Completed Voice Calls With No Linked Case', severity: 'high' },
    { title: 'Open Cases Not Linked to an Asset Record', severity: 'medium' },
  ],
  'Sharing & Security': [
    { title: 'Objects with Internal Public Read/Write OWD', severity: 'critical' },
    { title: 'Objects with External Public Read/Write OWD', severity: 'critical' },
    { title: 'Objects with Internal Public Read Only OWD', severity: 'medium' },
    { title: 'Objects with External Public Read Only OWD', severity: 'medium' },
    { title: 'Too Many Profiles Configured (>20)', severity: 'medium' },
    { title: 'Permission Sets Without Descriptions', severity: 'low' },
    { title: 'Excessive Sharing Rules (>50)', severity: 'high' },
    { title: 'Active Users with Modify All Data', severity: 'critical' },
    { title: 'Active Users Inactive for 90+ Days', severity: 'high' },
    { title: 'Integration/API Users Without IP Restrictions', severity: 'high' },
    { title: 'Standard Profiles Without Login IP Restrictions', severity: 'medium' },
    { title: 'Active Users Not Enrolled in MFA', severity: 'critical' },
    { title: 'Security Health Check Score Below Threshold', severity: 'critical' },
    { title: 'Active OAuth Access Tokens (>100)', severity: 'medium' },
    { title: 'Users with Standard-Assurance Sessions (No MFA Step-Up)', severity: 'medium' },
    { title: 'Users with Passwords That Never Expire', severity: 'high' },
    { title: 'Active Sites with Guest User Access', severity: 'high' },
    { title: 'Permission Sets Grant Privileged Access — Phishing-Resistant MFA Required', severity: 'high' },
    { title: 'Async Sharing Recalculation Release Update Not Activated', severity: 'medium' },
    { title: 'Guest Profiles with Case Read Access — Unauthenticated Data Exposure', severity: 'critical' },
    { title: 'Permission Set Groups Not in Use', severity: 'medium' },
    { title: 'Users Assigned 10+ Custom Permission Sets', severity: 'medium' },
    { title: 'Cloned System Administrator Profiles Detected', severity: 'critical' },
    { title: 'No Transaction Security Policies Configured', severity: 'low' },
    { title: 'Standard Profiles With No Active Users Assigned', severity: 'low' },
    { title: 'Custom Permission Sets Not Assigned to Any User', severity: 'low' },
    { title: 'Permission Set Groups Not Assigned to Any User', severity: 'low' },
    { title: 'Custom Permission Sets Last Modified by an Inactive User', severity: 'medium' },
    { title: 'Custom Permission Sets — Governance Review Recommended (100+)', severity: 'medium' },
    { title: 'Custom Permission Set Groups — Governance Review Recommended (50+)', severity: 'medium' },
    { title: 'Permission Set Groups Contain Only One Permission Set', severity: 'low' },
    { title: 'Roles in Hierarchy With No Active Users', severity: 'low' },
    { title: 'Role Hierarchy Depth Exceeds Recommended Maximum', severity: 'medium' },
    { title: 'Active Users With No Role Assigned', severity: 'low' },
    { title: 'Total Role Count Approaching Limit', severity: 'medium' },
    { title: 'Top-Level Roles With More Than 5 Users', severity: 'medium' },
    { title: 'Role Hierarchy Too Wide at Single Level', severity: 'medium' },
    { title: 'Profiles With "View All Data" Permission', severity: 'critical' },
    { title: 'Profiles With "Modify All Data" Permission', severity: 'critical' },
    { title: 'Permission Sets With Both View All and Modify All on an Object', severity: 'high' },
    { title: 'Public Groups Include "All Internal Users" or "All Partner Users"', severity: 'high' },
    { title: 'Active Users Have Not Changed Password in 365+ Days', severity: 'medium' },
    { title: 'Custom Profiles Have No Login IP Restrictions', severity: 'medium' },
  ],
  'Integrations': [
    { title: 'Remote Sites with Protocol Security Disabled', severity: 'critical' },
    { title: 'Inactive Remote Site Settings', severity: 'low' },
    { title: 'Connected Apps Without Descriptions', severity: 'low' },
    { title: 'Classes with Hardcoded HTTP Endpoints', severity: 'high' },
    { title: 'Named Credentials Using Password Authentication', severity: 'high' },
    { title: 'Named Credentials Using Per-User Auth', severity: 'medium' },
    { title: "Apex Classes on Retired API Versions (≤v30)", severity: 'critical' },
    { title: "Active PushTopics — Streaming API Deprecated Summer '26", severity: 'high' },
    { title: 'No External Credentials Configured', severity: 'medium' },
    { title: 'No Dedicated Integration User Profiles Found', severity: 'medium' },
    { title: 'Remote Site Settings Use Wildcard or Root Domain URLs', severity: 'high' },
  ],
  'Test Coverage': [
    { title: 'Low Test Class Ratio (<30%)', severity: 'high' },
    { title: 'Classes/Triggers with No Test Coverage', severity: 'critical' },
    { title: 'Components Below 75% Test Coverage', severity: 'high' },
    { title: 'Triggers Without a Dedicated Test Class', severity: 'medium' },
    { title: 'Test Classes That Never Call System.runAs() (PMD: ApexUnitTestClassShouldHaveRunAs)', severity: 'medium' },
    { title: 'Assert Statements Without a Message Parameter (PMD: ApexAssertionsShouldIncludeMessage)', severity: 'low' },
    { title: 'Test Methods Using Deprecated testMethod Keyword (PMD: ApexUnitTestMethodShouldHaveIsTestAnnotation)', severity: 'low' },
  ],
  'Org Limits': [
    { title: 'Data/File Storage Approaching Limit', severity: 'high' },
    { title: 'Org Limit ≥90% Consumed', severity: 'critical' },
    { title: 'Org Limit 75–89% Consumed', severity: 'high' },
    { title: 'Org Limit 50–74% Consumed', severity: 'medium' },
    { title: 'Active Apex Classes Approaching Org Limit', severity: 'high' },
    { title: 'Scheduled Apex Jobs Approaching 100-Job Limit', severity: 'medium' },
    { title: 'Custom Fields Per Object Approaching 500-Field Limit', severity: 'medium' },
    { title: 'No Platform Cache Partitions Configured', severity: 'low' },
    { title: 'Active Flows Approaching 2,000-Flow Limit', severity: 'medium' },
    { title: 'Relationship Fields Per Object Approaching 40-Relationship Limit', severity: 'medium' },
    { title: 'Custom Profiles Approaching ~1,500 Limit', severity: 'medium' },
    { title: 'Sharing Rules Per Object Approaching 300-Rule Limit', severity: 'medium' },
    { title: 'Total Apex Code Approaching 3M Character Limit', severity: 'medium' },
  ],
  'Duplicate Rules': [
    { title: 'No Duplicate Rules Configured', severity: 'high' },
    { title: 'Inactive Duplicate Rules', severity: 'medium' },
    { title: 'No Matching Rules Configured', severity: 'high' },
    { title: 'Duplicate Rules Without Descriptions', severity: 'low' },
  ],
  'Reports & Dashboards': [
    { title: 'Reports Not Run in 6+ Months (>50)', severity: 'medium' },
    { title: 'Dashboards Not Viewed in 6+ Months (>20)', severity: 'medium' },
    { title: 'Total Reports in Org (>2,000)', severity: 'medium' },
    { title: 'Reports Stored in Personal Folders', severity: 'medium' },
    { title: 'Reports Owned by Deactivated Users', severity: 'high' },
    { title: 'Dashboards Owned by Deactivated Users', severity: 'high' },
    { title: 'Custom Report Types With No Reports Built on Them', severity: 'low' },
    { title: 'Reports Never Run', severity: 'low' },
    { title: 'Dashboards Have Never Been Viewed', severity: 'low' },
  ],
  'Email Templates': [
    { title: 'Classic (Non-Lightning) Email Templates', severity: 'medium' },
    { title: 'Email Templates Not Modified in 2+ Years', severity: 'low' },
    { title: 'No Email Templates Found', severity: 'low' },
  ],
  'Platform Events': [
    { title: 'Platform Event Channels with No Active Subscribers', severity: 'high' },
    { title: 'Change Data Capture Entities Enabled (>20)', severity: 'medium' },
    { title: 'No Platform Events or CDC Configured', severity: 'low' },
  ],
  'Managed Packages': [
    { title: 'Managed Packages Installed (>20)', severity: 'medium' },
    { title: 'Beta Managed Packages Installed in Org', severity: 'high' },
    { title: 'Managed Packages — Review for Currency', severity: 'low' },
    { title: 'Managed Packages With No Active Licensed Users', severity: 'medium' },
  ],
  'Custom Metadata': [
    { title: 'Custom Settings in Use — Legacy Configuration Pattern', severity: 'medium' },
    { title: 'Custom Settings Without Descriptions', severity: 'low' },
    { title: 'No Custom Metadata Types Found', severity: 'medium' },
    { title: 'Custom Metadata Types With No Records', severity: 'low' },
  ],
  'Record Types & Layouts': [
    { title: 'Inactive Record Types', severity: 'medium' },
    { title: 'Custom Record Types Across Org (>100)', severity: 'medium' },
    { title: 'Record Types Without Descriptions (>10)', severity: 'low' },
    { title: 'Page Layouts Configured (>100)', severity: 'medium' },
    { title: 'Page Layouts Not Assigned to Any Profile or Record Type', severity: 'medium' },
    { title: 'Page Layouts With Excessive Field Count', severity: 'medium' },
    { title: 'Lightning Pages With No Views in Last 30 Days', severity: 'low' },
  ],
  'Einstein & AI': [
    { title: 'Einstein Generative AI / Agentforce Not Enabled', severity: 'low' },
    { title: 'Einstein Enabled but No Prompt Templates Configured', severity: 'medium' },
    { title: 'Inactive Bot/Agent Definitions', severity: 'medium' },
    { title: 'Einstein/Agentforce Enabled but No Implementation Found', severity: 'low' },
    { title: 'Einstein AI Applications Exist but None Are Active', severity: 'medium' },
    { title: 'Einstein Case Classification — Insufficient Training Data', severity: 'high' },
    { title: 'Agentforce Bots Exist but No Agent Topics Configured', severity: 'high' },
    { title: 'Agentforce Topics Configured but No Agent Actions Defined', severity: 'high' },
    { title: 'Agentforce Active but Data Cloud Not Connected', severity: 'medium' },
  ],
  'Experience Cloud': [
    { title: 'Experience Sites Using Legacy Template (Aura/Visualforce)', severity: 'high' },
    { title: 'Inactive/Draft Experience Cloud Sites', severity: 'low' },
    { title: 'Sites with Self-Registration Enabled', severity: 'medium' },
    { title: 'Active Sites with Guest User Access', severity: 'medium' },
    { title: 'Active Sites Without a Custom Domain', severity: 'low' },
    { title: 'Active Sites — Review for Governance (>5)', severity: 'medium' },
    { title: 'Live Sites Without CDN Enabled', severity: 'low' },
    { title: 'Custom Domains Without HTTPS Enforced', severity: 'high' },
    { title: "WCAG 2.2 Accessibility Release Updates Not Enabled", severity: 'medium' },
    { title: 'Active Sites with Clickjack Protection Disabled (AllowAll)', severity: 'critical' },
    { title: 'Live Sites with Browser XSS Protection Disabled', severity: 'medium' },
    { title: 'Live Sites with Content Sniffing Protection Disabled', severity: 'medium' },
    { title: 'Aura Sites with Guest Page Caching Disabled (GuestCacheMaxAge = 0)', severity: 'high' },
    { title: 'Sites with More Than 30 Experience Builder Pages', severity: 'medium' },
    { title: 'Experience Cloud Sites with Over 100,000 Members', severity: 'medium' },
    { title: 'Live Sites with Unknown Template Type', severity: 'low' },
    { title: 'Experience Cloud Users With System Administrator Profile', severity: 'critical' },
    { title: 'Guest User Profile Has "View All Data" or "Modify All Data" Permission', severity: 'critical' },
    { title: 'Guest User Profile Has "API Enabled" Permission', severity: 'high' },
    { title: 'Guest User Profile Has Write Access on PII Objects (Account, Contact, Lead)', severity: 'high' },
    { title: 'Guest User Profile Has Read Access on Sensitive Objects (Case, Opportunity, Contract, Order)', severity: 'high' },
    { title: 'Guest User Profile Has Report Access (Run Reports / Export Report)', severity: 'high' },
    { title: 'Guest User Profile Has "Manage External Users" Permission', severity: 'high' },
    { title: 'Active Sites With Guest User API Access Enabled', severity: 'high' },
    { title: 'Public File Links With No Expiry Date (Content Deliveries)', severity: 'high' },
    { title: 'CSP Trusted Sites Exceeding 10 Domains — Data Exfiltration Risk', severity: 'medium' },
    { title: 'Portal/Community User Profiles With "API Enabled" Permission', severity: 'medium' },
  ],
  'Connected App Security': [
    { title: 'Connected Apps Without Session Timeout', severity: 'high' },
    { title: 'Connected Apps Without Descriptions', severity: 'medium' },
    { title: 'Connected Apps with 20+ Active OAuth Tokens', severity: 'medium' },
    { title: 'Stale OAuth Tokens Not Used in 90+ Days', severity: 'high' },
    { title: 'Duplicate Connected App Names Detected', severity: 'medium' },
    { title: 'Total Connected Apps in Org (>30)', severity: 'low' },
    { title: 'Active Outbound Messages — Session ID Auth Retired Feb 2026', severity: 'high' },
    { title: 'Certificates Exceed 200-Day Maximum Lifespan', severity: 'medium' },
    { title: 'CTI / Telephony Connected Apps Without Session Timeout', severity: 'medium' },
    { title: "Traditional Connected Apps — External Client Apps Are Spring '26 Standard", severity: 'medium' },
    { title: 'OAuth Tokens Belonging to Deactivated Users', severity: 'high' },
    { title: 'Connected Apps Bypassing IP Login Restrictions', severity: 'medium' },
    { title: 'Salesforce Certificate Expiring Within 90 Days', severity: 'high' },
  ],
  'OAuth Compliance': [
    { title: 'Managed Package Connected Apps — Contact ISVs for March 2027 Compliance Confirmation', severity: 'medium' },
    { title: 'High Count of Managed Package Connected Apps Requiring ISV Action (10+)', severity: 'high' },
    { title: 'Org-Owned Connected Apps Not Requiring PKCE', severity: 'high' },
    { title: 'Connected Apps Using Authorization Code Flow Without PKCE — Highest Risk Configuration', severity: 'critical' },
    { title: 'Org-Owned Connected Apps Without Refresh Token Rotation', severity: 'high' },
    { title: 'Org-Owned Connected Apps Without DPoP Token Binding', severity: 'high' },
    { title: 'Connected Apps Fail All Three March 2027 Controls — PKCE, RTR, and DPoP Not Configured', severity: 'critical' },
    { title: 'Connected Apps Open to All Users Without Refresh Token Rotation', severity: 'high' },
    { title: 'Connected Apps With Infinite or Long-Lived Refresh Token Lifetime', severity: 'medium' },
    { title: 'External Client Apps Detected — March 2027 OAuth Compliance Status Unverified', severity: 'medium' },
    { title: 'External Client Apps Present in Org That Does Not Fully Enforce PKCE — Likely Non-Compliant', severity: 'medium' },
    { title: 'Connected Apps With Relaxed IP Restrictions and No Refresh Token Rotation — Compounded Token Risk', severity: 'high' },
    { title: 'Connected/External Apps Require Remediation Before March 30, 2027', severity: 'high' },
    { title: 'PKCE, RTR, and DPoP Compliance Could Not Be Assessed — Metadata API Unavailable', severity: 'medium' },
  ],
  'LWC & Components': [
    { title: 'LWC Bundles Without Descriptions', severity: 'low' },
    { title: 'LWC Bundles on Outdated API Versions (< v57)', severity: 'medium' },
    { title: 'LWC Bundles on Retired API Versions (≤ v30)', severity: 'critical' },
    { title: 'Aura Components vs LWC — Migration Debt', severity: 'medium' },
    { title: 'Aura Components with No LWC Migration Started (zero LWC bundles)', severity: 'high' },
    { title: 'Aura Components with Custom RENDERER', severity: 'medium' },
    { title: 'Aura Application/Component Events Defined (>5)', severity: 'low' },
    { title: 'LWC Bundles Without Jest Test Files', severity: 'medium' },
    { title: 'Components Not Modified in 2+ Years', severity: 'low' },
    { title: 'Managed Package LWC Components Modified', severity: 'medium' },
    { title: 'LWC Components Contain debugger Statements', severity: 'critical' },
    { title: 'LWC Components Use .innerHTML (XSS Risk)', severity: 'high' },
    { title: 'LWC Components Query the Document Directly', severity: 'high' },
    { title: 'LWC Components Add Event Listeners Without Removing Them', severity: 'medium' },
    { title: 'LWC Components Use Async Timer Operations', severity: 'medium' },
    { title: 'LWC Components Reference Browser Globals (SSR Incompatible)', severity: 'medium' },
    { title: 'LWC Components Reference process.env.NODE_ENV', severity: 'low' },
    { title: 'LWC Components Have Duplicate Import Statements', severity: 'low' },
    { title: 'LWC Components Use eval()', severity: 'critical' },
    { title: 'LWC Components Contain console Statements', severity: 'medium' },
    { title: 'LWC Components Use Deprecated @track Decorator', severity: 'low' },
    { title: 'LWC Components Use JSON.parse(JSON.stringify()) for Cloning', severity: 'medium' },
    { title: 'LWC Components Mutate Inline Styles via JavaScript', severity: 'low' },
    { title: 'LWC Components Exceed 500 Lines of JavaScript', severity: 'medium' },
    { title: 'LWC Components Use Deprecated if:true / if:false Directives', severity: 'medium' },
    { title: 'LWC Components Use for:each Without a key Attribute', severity: 'high' },
    { title: 'LWC Components Use Inline style= Attributes in Templates', severity: 'low' },
    { title: 'LWC Components Fire Events with bubbles:true AND composed:true', severity: 'high' },
    { title: 'LWC Components Override SLDS Classes with Hardcoded Colors', severity: 'medium' },
    { title: 'LWC Components Subscribe to LMS or EmpApi Without Unsubscribing', severity: 'medium' },
    { title: 'LWC Components Call Wire-Adaptable Functions Imperatively in connectedCallback', severity: 'medium' },
    { title: 'LWC Components Subscribe to a Redux Store Without Unsubscribing', severity: 'high' },
    { title: 'LWC Components Have Production Logging Flags Enabled', severity: 'high' },
    { title: 'LWC Components Write to sessionStorage With Dynamic Keys and No Cleanup', severity: 'medium' },
    { title: 'LWC Components Use Nested JSON.stringify (Double Serialization)', severity: 'medium' },
    { title: 'LWC Component Uses loadScript — LWS Sandbox Overhead', severity: 'high' },
    { title: 'LWC Components Write to the Global window Namespace', severity: 'medium' },
    { title: 'LWC Component Has Excessive Public @api Properties (10+)', severity: 'medium' },
    { title: 'LWC Components Listen to window postMessage Without Origin Validation', severity: 'high' },
    { title: 'Lightning Pages Not Modified in 2+ Years', severity: 'low' },
    { title: 'Lightning Pages — Governance Review Recommended (>50)', severity: 'low' },
    { title: 'Objects with 4+ Lightning Record Pages', severity: 'low' },
    { title: 'Visualforce Pages in Org — Legacy UI Technology', severity: 'medium' },
    { title: 'Visualforce Pages on Old API Versions (< v50)', severity: 'high' },
    { title: 'Visualforce Pages Without Descriptions', severity: 'low' },
    { title: 'Visualforce Pages Enabled for Salesforce Mobile — Poor UX', severity: 'medium' },
  ],
  'Aura Components': [
    { title: 'Aura Controllers/Helpers Contain console Statements', severity: 'medium' },
    { title: 'Aura Components Use document.querySelector Instead of component.find()', severity: 'high' },
    { title: 'Aura Components Use eval()', severity: 'critical' },
    { title: 'Aura Components Use Deprecated ui: Namespace Components', severity: 'high' },
    { title: 'Aura Components Call Server Actions in the Render Lifecycle', severity: 'high' },
    { title: 'Aura Components Contain Hardcoded Salesforce Instance URLs', severity: 'high' },
    { title: 'Aura Components Use aura:unescapedHtml with Dynamic Binding (XSS Risk)', severity: 'high' },
    { title: 'Aura Components Fire Application Events (Use Lightning Message Service Instead)', severity: 'medium' },
    { title: 'Aura Components Missing component.isValid() Before component.set() in Async Callbacks', severity: 'high' },
    { title: 'Aura Components Use setTimeout/setInterval Without Cleanup in destroy Handler', severity: 'medium' },
    { title: 'Aura Components Make Server Calls Without an ERROR State Callback', severity: 'medium' },
    { title: 'Aura Components Use force: Namespace Components (Deprecated)', severity: 'medium' },
    { title: 'Aura Components Access window Properties Directly (LWS Migration Blocker)', severity: 'high' },
    { title: 'Aura Components Use aura:waiting/aura:doneWaiting for Loading State', severity: 'medium' },
    { title: 'Aura Components Have Nested aura:iteration (O(n²) Render Cost)', severity: 'medium' },
    { title: 'Aura Components Call $A.enqueueAction Inside Loops', severity: 'high' },
    { title: 'Aura Components Call component.find() Inside Loops', severity: 'medium' },
    { title: 'Aura Components Have RENDERER DOM Mutations Without unrender Cleanup', severity: 'high' },
    { title: 'Aura Components Listen to window postMessage Without Origin Validation', severity: 'high' },
    { title: 'Aura Components Register Application Event Handlers Without Removing Them in destroy', severity: 'medium' },
    { title: 'Aura Components Use $A.createComponent() for Dynamic Component Creation', severity: 'medium' },
    { title: 'Aura Components Have aura:registerEvent Definitions That Are Never Fired', severity: 'low' },
    { title: 'Aura Components Use fetch/XHR Without Abort Cleanup', severity: 'medium' },
    { title: 'Aura Components Fire force:refreshView from High-Frequency Event Handlers', severity: 'medium' },
    { title: 'Aura Components Use $A.storageService Without Error Handling', severity: 'low' },
    { title: 'Apex Classes With @AuraEnabled Methods Declared "without sharing"', severity: 'high' },
    { title: 'Apex Classes With @AuraEnabled Methods and No Sharing Keyword Declared', severity: 'medium' },
    { title: 'Aura Components Marked access="global" on Org With Guest-Accessible Experience Cloud Sites', severity: 'medium' },
  ],
  'OmniStudio': [
    { title: 'Inactive OmniScripts', severity: 'medium' },
    { title: 'OmniScripts Without Descriptions', severity: 'low' },
    { title: 'OmniScripts Not Modified in 2+ Years', severity: 'low' },
    { title: 'OmniScript Types with Multiple Active Versions', severity: 'high' },
    { title: 'Active OmniScripts in Test Mode', severity: 'critical' },
    { title: 'Active Integration Procedures in Test Mode', severity: 'critical' },
    { title: 'Inactive Integration Procedures', severity: 'medium' },
    { title: 'Integration Procedures Without Descriptions', severity: 'low' },
    { title: 'Integration Procedures Not Modified in 2+ Years', severity: 'low' },
    { title: 'Inactive DataRaptors / Data Transforms', severity: 'medium' },
    { title: 'DataRaptors / Data Transforms Without Descriptions', severity: 'low' },
    { title: 'DataRaptors / Data Transforms Not Modified in 2+ Years', severity: 'low' },
    { title: 'Extract DataRaptors Without Turbo Extract', severity: 'medium' },
    { title: 'Inactive FlexCards', severity: 'low' },
    { title: 'FlexCards Not Modified in 2+ Years', severity: 'low' },
    { title: 'FlexCards Without Descriptions', severity: 'low' },
    { title: 'OmniStudio Managed Package Version Outdated', severity: 'medium' },
    { title: 'DataRaptors / Data Transforms — High Volume (>100)', severity: 'medium' },
    { title: 'Active OmniScripts Still Using Aura Runtime (LWC Disabled)', severity: 'high' },
    { title: 'Active Integration Procedures With No Error-Handling Element', severity: 'high' },
    { title: 'Standard Extract DataRaptors — No Turbo Extract in Use', severity: 'medium' },
    { title: 'Standard Extract DataRaptors vs Turbo Extract — Consider More Turbo', severity: 'low' },
    { title: 'OmniScripts With Spaces in Type or SubType (Naming Convention)', severity: 'low' },
    { title: 'Active OmniScripts Using Deprecated Remote Action Elements', severity: 'high' },
    { title: 'Legacy Knowledge Article Types Still in Schema', severity: 'high' },
  ],
  'Performance': [
    { title: 'Apex Classes Over 1,000 Lines', severity: 'medium' },
    { title: 'Objects with Multiple Active Triggers', severity: 'high' },
    { title: 'Batch Apex Jobs Running Concurrently (>3)', severity: 'high' },
    { title: 'Active Debug Trace Flags', severity: 'high' },
    { title: 'Async Apex Jobs Queued (>50)', severity: 'high' },
    { title: 'Future/Queueable Jobs Pending (>20)', severity: 'medium' },
    { title: 'Async Apex Failures in the Last 30 Days (High)', severity: 'high' },
    { title: 'Async Apex Failures in the Last 30 Days (Low)', severity: 'medium' },
    { title: 'Scheduled Apex Jobs Waiting (>20)', severity: 'medium' },
    { title: 'Active Scheduled Flows (>10)', severity: 'medium' },
    { title: 'Objects with 4+ Record-Triggered Flows', severity: 'medium' },
    { title: 'Platform Cache Not Configured', severity: 'low' },
    { title: 'Custom Objects with 300+ Fields', severity: 'medium' },
    { title: 'Aura Component Bundles Still Deployed (>50)', severity: 'low' },
    { title: 'Objects with 6+ Lightning Pages', severity: 'low' },
    { title: 'Event Monitoring Not Producing Logs (Last 7 Days)', severity: 'low' },
    { title: 'Async Jobs Stuck in Processing 24+ Hours', severity: 'high' },
    { title: 'Total Active Flows Exceeds 300', severity: 'medium' },
    { title: 'Apex Classes Exceed 5,000 Lines', severity: 'high' },
    { title: 'Large Static Resources Over 500 KB', severity: 'medium' },
    { title: 'Objects Have Both Apex Triggers and Record-Triggered Flows', severity: 'high' },
    { title: 'Apex Class Scheduled More Than Once', severity: 'medium' },
  ],
  'Notes & Attachments': [
    { title: 'Legacy Note Records Found', severity: 'high' },
    { title: 'Legacy Attachment Records Found', severity: 'high' },
    { title: 'Enhanced Notes Not Enabled', severity: 'medium' },
    { title: 'Orphaned ContentDocument Records', severity: 'medium' },
    { title: 'Files Larger Than 25 MB', severity: 'medium' },
    { title: 'Files With No Title', severity: 'low' },
    { title: 'Files Shared Externally via Content Delivery', severity: 'high' },
    { title: 'No Salesforce Content Libraries Configured', severity: 'low' },
    { title: 'Files Permanently Shared Externally (No Expiry)', severity: 'high' },
    { title: 'Objects with 10,000+ File Attachments', severity: 'medium' },
    { title: 'Files Not Viewed in 2+ Years', severity: 'low' },
    { title: 'File Distribution Across Objects', severity: 'low' },
  ],
  'Flow Quality': [
    { title: 'Active Process Builder Flows', severity: 'high' },
    { title: 'Flows with Database Operations Inside Loops', severity: 'high' },
    { title: 'Flows Perform CRUD in System Context Without Sharing', severity: 'high' },
    { title: 'Flows Perform CRUD in System Context With Sharing', severity: 'low' },
    { title: 'Flow With Multiple Active Versions', severity: 'high' },
    { title: 'Active Flows Last Modified by a Deactivated User', severity: 'low' },
    { title: 'Flows Missing Descriptions', severity: 'low' },
    { title: 'Flow With More Than 50 Elements', severity: 'medium' },
    { title: 'Active Flows on Outdated API Versions (Pre-Summer \'17)', severity: 'medium' },
    { title: 'Abandoned Flows — No Active Version', severity: 'medium' },
    { title: 'Active Flows Not Modified in Over 2 Years', severity: 'low' },
    { title: 'Obsolete Flow Versions Accumulating', severity: 'medium' },
    { title: 'Flows Approaching 50-Version Limit', severity: 'medium' },
    { title: 'Flow Interviews Paused for Over 30 Days', severity: 'low' },
    { title: 'Paused Flow Interviews Owned by Deactivated Users', severity: 'medium' },
    { title: 'Record-Triggered Flows on High-Volume Objects', severity: 'low' },
  ],
};

// Group colors: accent for left border on category cards
const GROUP_COLORS: Record<string, string> = {
  'Security & Access':          '#e74c3c', // red
  'Code & Development':         '#8e44ad', // purple
  'Performance & Limits':       '#d35400', // orange
  'Configuration & Architecture':'#00bcd4', // teal
  'CRM & Service':              '#27ae60', // green
  'Governance & Hygiene':       '#e8a838', // amber/gold
};

const CATEGORIES = [
  // ── Security & Access ──────────────────────────────────────────
  { icon: '🔒',  name: 'Sharing & Security',      group: 'Security & Access' },
  { icon: '🛡️',  name: 'Connected App Security',  group: 'Security & Access' },
  { icon: '🔐',  name: 'OAuth Compliance',         group: 'Security & Access' },
  { icon: '🌐',  name: 'Experience Cloud',        group: 'Security & Access' },
  // ── Code & Development ─────────────────────────────────────────
  { icon: '💻',  name: 'Code Quality',            group: 'Code & Development' },
  { icon: '🧪',  name: 'Test Coverage',           group: 'Code & Development' },
  { icon: '⚡',  name: 'LWC & Components',        group: 'Code & Development' },
  { icon: '🏗️',  name: 'Aura Components',        group: 'Code & Development' },
  { icon: '🎨',  name: 'OmniStudio',             group: 'Code & Development' },
  { icon: '🔀',  name: 'Flow Quality',            group: 'Code & Development' },
  // ── Performance & Limits ───────────────────────────────────────
  { icon: '🚀',  name: 'Performance',             group: 'Performance & Limits' },
  { icon: '📊',  name: 'Org Limits',              group: 'Performance & Limits' },
  { icon: '⚡',  name: 'Platform Events',         group: 'Performance & Limits' },
  // ── Configuration & Architecture ──────────────────────────────
  { icon: '⚙️',  name: 'Configuration',          group: 'Configuration & Architecture' },
  { icon: '🗄️',  name: 'Data Model',              group: 'Configuration & Architecture' },
  { icon: '📋',  name: 'Record Types & Layouts',  group: 'Configuration & Architecture' },
  { icon: '🔧',  name: 'Custom Metadata',         group: 'Configuration & Architecture' },
  { icon: '🔁',  name: 'Duplicate Rules',         group: 'Configuration & Architecture' },
  { icon: '🔌',  name: 'Integrations',            group: 'Configuration & Architecture' },
  // ── CRM & Service ──────────────────────────────────────────────
  { icon: '🎧',  name: 'Service Cloud',           group: 'CRM & Service' },
  { icon: '🤖',  name: 'Einstein & AI',           group: 'CRM & Service' },
  { icon: '📦',  name: 'Managed Packages',        group: 'CRM & Service' },
  // ── Governance & Hygiene ───────────────────────────────────────
  { icon: '📈',  name: 'Reports & Dashboards',    group: 'Governance & Hygiene' },
  { icon: '📧',  name: 'Email Templates',         group: 'Governance & Hygiene' },
  { icon: '📎',  name: 'Notes & Attachments',     group: 'Governance & Hygiene' },
];

const TOTAL_CHECKS = Object.values(CATEGORY_CHECKS).reduce((sum, arr) => sum + arr.length, 0);

const SEVERITY_COLORS: Record<Severity, { bg: string; color: string; label: string }> = {
  critical: { bg: '#fde8e8', color: '#c0392b', label: 'Critical' },
  high:     { bg: '#fef3e2', color: '#d35400', label: 'High' },
  medium:   { bg: '#fef9e7', color: '#b8860b', label: 'Medium' },
  low:      { bg: '#e8f8f0', color: '#27ae60', label: 'Low' },
};

export const LoginPage: React.FC = () => {
  const [loginUrl, setLoginUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('error');
    if (errParam === 'auth_failed') {
      setError('Authentication failed. Check your Client ID, Client Secret, and Callback URL in your Connected App.');
    } else if (errParam === 'missing_credentials') {
      setError('Client ID and Client Secret are required.');
    } else if (errParam === 'session_error') {
      setError('Session error — please try again.');
    } else if (errParam) {
      setError(`Salesforce error: ${decodeURIComponent(errParam)}`);
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const { loginUrl: u, clientId: id, clientSecret: s } = JSON.parse(saved);
        if (u) setLoginUrl(u);
        if (id) setClientId(id);
        if (s) setClientSecret(s);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setSelectedCategory(null); setShowSetupGuide(false); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedCategory, showSetupGuide]);

  const handleLogin = () => {
    if (!loginUrl.trim() || !clientId.trim() || !clientSecret.trim()) {
      setError('All three fields are required.');
      return;
    }
    let url = loginUrl.trim();
    if (!url.startsWith('http')) url = 'https://' + url;
    url = url.replace(/\/$/, '');

    if (remember) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ loginUrl: url, clientId: clientId.trim(), clientSecret: clientSecret.trim() }));
      } catch {}
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }

    const params = new URLSearchParams({ loginUrl: url, clientId: clientId.trim(), clientSecret: clientSecret.trim() });
    window.location.href = `/auth/login?${params.toString()}`;
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '6px',
    border: '1px solid #dde1e7',
    fontSize: '0.875rem',
    boxSizing: 'border-box',
    marginTop: '5px',
    outline: 'none',
    color: '#2c3e50',
    backgroundColor: '#fafbfc',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#5a6472',
    letterSpacing: '0.02em',
    textTransform: 'uppercase',
  };

  const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const modalChecks = selectedCategory
    ? [...(CATEGORY_CHECKS[selectedCategory] || [])].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    : [];

  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      {/* ── LEFT PANEL ── */}
      <div style={{
        flex: '0 0 60%',
        background: 'linear-gradient(145deg, #032D60 0%, #0070D2 60%, #1589EE 100%)',
        color: 'white',
        padding: '20px 40px',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'hidden',
      }}>
        {/* Header */}
        <div style={{ marginBottom: '10px' }}>
          {/* Wordmark */}
          <div style={{ marginBottom: '6px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 500, opacity: 0.85, letterSpacing: '0.05em' }}>
              SALESFORCE TECH DEBT ASSESSOR
            </span>
          </div>

          <h1 style={{
            fontSize: '1.8rem',
            fontWeight: 700,
            margin: '0 0 2px',
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
          }}>
            Know your org's health in minutes.
          </h1>

          <p style={{ fontSize: '0.85rem', opacity: 0.75, margin: '0 0 4px', fontWeight: 400 }}>
            by <strong style={{ opacity: 1 }}>Steven Bilgram</strong>, Success Architect
          </p>

          <p style={{
            fontSize: '0.85rem',
            lineHeight: 1.5,
            opacity: 0.88,
            maxWidth: '520px',
            marginTop: '6px',
          }}>
            Connects securely to your Salesforce org via OAuth and runs a comprehensive
            read-only scan across <strong>{TOTAL_CHECKS} checks</strong> in {CATEGORIES.length} categories —
            surfacing technical debt, security gaps, and configuration anti-patterns with
            actionable recommendations.
          </p>
        </div>

        {/* Stats bar */}
        <div style={{
          display: 'flex',
          gap: '32px',
          marginBottom: '10px',
          paddingBottom: '10px',
          borderBottom: '1px solid rgba(255,255,255,0.2)',
        }}>
          {[
            { value: TOTAL_CHECKS, label: 'Total Checks' },
            { value: CATEGORIES.length, label: 'Categories' },
            { value: '100%', label: 'Read-Only' },
          ].map(stat => (
            <div key={stat.label}>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1 }}>{stat.value}</div>
              <div style={{ fontSize: '0.72rem', opacity: 0.7, marginTop: '3px', letterSpacing: '0.03em' }}>{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Category grid */}
        <div style={{ marginBottom: '6px' }}>
          <p style={{ fontSize: '0.72rem', opacity: 0.6, margin: '0 0 6px', letterSpacing: '0.03em' }}>
            Click any category to see all checks
          </p>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '7px',
          }}>
            {CATEGORIES.map(cat => {
              const accentColor = GROUP_COLORS[cat.group] || 'rgba(255,255,255,0.4)';
              const isHovered = hoveredCategory === cat.name;
              return (
                <div
                  key={cat.name}
                  onClick={() => setSelectedCategory(cat.name)}
                  onMouseEnter={() => setHoveredCategory(cat.name)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  style={{
                    backgroundColor: isHovered
                      ? 'rgba(255,255,255,0.2)'
                      : 'rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    padding: '8px 10px 8px 10px',
                    backdropFilter: 'blur(4px)',
                    borderTop: isHovered ? '1px solid rgba(255,255,255,0.35)' : '1px solid rgba(255,255,255,0.12)',
                    borderRight: isHovered ? '1px solid rgba(255,255,255,0.35)' : '1px solid rgba(255,255,255,0.12)',
                    borderBottom: isHovered ? '1px solid rgba(255,255,255,0.35)' : '1px solid rgba(255,255,255,0.12)',
                    borderLeft: `3px solid ${accentColor}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    transition: 'background-color 0.12s, border-color 0.12s',
                    userSelect: 'none',
                  }}
                >
                  <span style={{ fontSize: '1.1rem', flexShrink: 0 }}>{cat.icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {cat.name}
                    </div>
                    <div style={{
                      fontSize: '0.7rem',
                      opacity: 0.65,
                      marginTop: '1px',
                    }}>
                      {(CATEGORY_CHECKS[cat.name] || []).length} check{(CATEGORY_CHECKS[cat.name] || []).length !== 1 ? 's' : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Group legend */}
        <div style={{
          marginTop: '4px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '5px 14px',
        }}>
          {Object.entries(GROUP_COLORS).map(([group, color]) => (
            <div key={group} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{
                width: '10px',
                height: '10px',
                borderRadius: '2px',
                backgroundColor: color,
                flexShrink: 0,
              }} />
              <span style={{ fontSize: '0.68rem', opacity: 0.7, whiteSpace: 'nowrap' }}>
                {group}
              </span>
            </div>
          ))}
        </div>

        {/* Footer note */}
        <div style={{
          marginTop: '8px',
          paddingTop: '8px',
          borderTop: '1px solid rgba(255,255,255,0.15)',
        }}>
          <p style={{
            margin: 0,
            fontSize: '0.72rem',
            color: 'rgba(255,255,255,0.75)',
            lineHeight: 1.5,
          }}>
            Read-only OAuth access · No data stored · Credentials saved locally only
          </p>
        </div>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div style={{
        flex: '0 0 40%',
        backgroundColor: '#f8f9fa',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 40px',
      }}>
        <div style={{ width: '100%', maxWidth: '380px' }}>

          {/* Disclaimer box */}
          <div style={{
            backgroundColor: '#eaf1fb',
            border: '1.5px solid #0070d2',
            borderRadius: '8px',
            padding: '14px 16px',
            marginBottom: '28px',
          }}>
            <p style={{
              margin: '0 0 6px',
              fontSize: '0.82rem',
              fontWeight: 700,
              color: '#032d60',
              lineHeight: 1.4,
            }}>
              Important Disclaimer
            </p>
            <p style={{
              margin: 0,
              fontSize: '0.80rem',
              color: '#032d60',
              lineHeight: 1.55,
            }}>
              Tech Debt Assessor is provided "as is," without warranties. Its assessments and recommendations reflect my professional experience as a technical architect but are intended as decision-support guidance, not legal, regulatory, or financial advice.
            </p>
            <p style={{
              margin: '8px 0 0',
              fontSize: '0.80rem',
              color: '#032d60',
              lineHeight: 1.55,
            }}>
              Users are responsible for validating results and adapting recommendations to their specific environment, requirements, and risks. I accept no liability for its use or misuse; by using the software, you accept these terms.
            </p>
          </div>

          <h2 style={{
            fontSize: '1.4rem',
            fontWeight: 700,
            color: '#1a2332',
            margin: '0 0 6px',
          }}>
            Connect your org
          </h2>
          <p style={{ fontSize: '0.85rem', color: '#7f8c8d', margin: '0 0 32px', lineHeight: 1.5 }}>
            Enter your Connected App credentials to authenticate via Salesforce OAuth.
          </p>

          {error && (
            <div style={{
              backgroundColor: '#fdf0ed',
              border: '1px solid #e74c3c',
              borderRadius: '6px',
              padding: '10px 14px',
              marginBottom: '20px',
              fontSize: '0.82rem',
              color: '#c0392b',
            }}>
              {error}
            </div>
          )}

          <div style={{ marginBottom: '16px' }}>
            <label style={labelStyle}>
              Org / Sandbox URL
              <input
                type="text"
                placeholder="https://company--uat.sandbox.my.salesforce.com"
                value={loginUrl}
                onChange={e => { setLoginUrl(e.target.value); setError(''); }}
                style={inputStyle}
              />
            </label>
            <p style={{ fontSize: '0.72rem', color: '#aaa', margin: '4px 0 0' }}>
              Use your org's My Domain URL
            </p>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={labelStyle}>
              Client ID (Consumer Key)
              <input
                type="text"
                placeholder="3MVG9..."
                value={clientId}
                onChange={e => { setClientId(e.target.value); setError(''); }}
                style={inputStyle}
              />
            </label>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={labelStyle}>
              Client Secret (Consumer Secret)
              <input
                type="password"
                placeholder="••••••••••••••••"
                value={clientSecret}
                onChange={e => { setClientSecret(e.target.value); setError(''); }}
                style={inputStyle}
              />
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '24px' }}>
            <input
              type="checkbox"
              id="remember"
              checked={remember}
              onChange={e => setRemember(e.target.checked)}
              style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: '#0070D2' }}
            />
            <label htmlFor="remember" style={{ fontSize: '0.8rem', color: '#5a6472', cursor: 'pointer' }}>
              Remember credentials on this device
            </label>
          </div>

          <button
            onClick={handleLogin}
            style={{
              background: 'linear-gradient(135deg, #0070D2 0%, #1589EE 100%)',
              color: 'white',
              border: 'none',
              padding: '14px 24px',
              borderRadius: '8px',
              fontSize: '0.95rem',
              fontWeight: 600,
              cursor: 'pointer',
              width: '100%',
              letterSpacing: '0.01em',
              boxShadow: '0 2px 8px rgba(0,112,210,0.35)',
              transition: 'opacity 0.15s, transform 0.1s',
            }}
            onMouseOver={e => { e.currentTarget.style.opacity = '0.92'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseOut={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            Connect to Salesforce →
          </button>

          <p style={{ marginTop: '20px', fontSize: '0.72rem', color: '#bdc3c7', lineHeight: 1.6, textAlign: 'center' }}>
            Need Instructions?{' '}
            <button
              onClick={() => setShowSetupGuide(true)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#0070D2',
                fontWeight: 500,
                fontSize: '0.72rem',
                cursor: 'pointer',
                textDecoration: 'none',
              }}
            >
              See the setup guide →
            </button>
          </p>
        </div>
      </div>

      {/* ── SETUP GUIDE MODAL ── */}
      {showSetupGuide && (
        <div
          onClick={() => setShowSetupGuide(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '24px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              backgroundColor: 'white',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '82vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div style={{
              padding: '20px 24px 16px',
              borderBottom: '1px solid #f0f0f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexShrink: 0,
              background: 'linear-gradient(135deg, #032D60 0%, #0070D2 100%)',
              color: 'white',
            }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 700 }}>
                  Setup Guide
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.75 }}>
                  Register the app once per Salesforce org you want to assess
                </p>
              </div>
              <button
                onClick={() => setShowSetupGuide(false)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '28px',
                  height: '28px',
                  fontSize: '1.1rem',
                  cursor: 'pointer',
                  color: 'white',
                  lineHeight: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {/* Scrollable content */}
            <div style={{ overflowY: 'auto', padding: '20px 24px 28px', fontSize: '0.875rem', color: '#2c3e50', lineHeight: 1.6 }}>

              {/* Which type? */}
              <div style={{ backgroundColor: '#f0f7ff', borderRadius: '8px', padding: '14px 16px', marginBottom: '20px', border: '1px solid #cce0ff' }}>
                <p style={{ margin: '0 0 8px', fontWeight: 600, color: '#0070D2' }}>How to tell which setup your org uses</p>
                <p style={{ margin: '0 0 4px' }}>
                  <strong>External Client App</strong> — newer orgs (Spring '25+). Go to Setup and search for <strong>"External Client Apps"</strong>. If it appears, use Option A.
                </p>
                <p style={{ margin: 0 }}>
                  <strong>Connected App</strong> — older orgs. Go to Setup → <strong>App Manager</strong>. If you see a <strong>"New Connected App"</strong> button, use Option B.
                </p>
              </div>

              {/* Option A */}
              <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#032D60', borderBottom: '2px solid #0070D2', paddingBottom: '6px' }}>
                Option A — External Client App (newer orgs, Spring '25+)
              </h4>
              <ol style={{ margin: '0 0 20px', paddingLeft: '20px' }}>
                {[
                  <>Log in as an Administrator → <strong>Setup → External Client Apps → New</strong></>,
                  <>Fill in: <strong>Label:</strong> SF Tech Debt Assessor · <strong>API Name:</strong> SF_Tech_Debt_Assessor · <strong>Contact Email:</strong> your email</>,
                  <>Under <strong>OAuth Settings</strong>, check <strong>Enable OAuth</strong></>,
                  <>Set <strong>Callback URL</strong> to:<br />
                    <code style={{ display: 'inline-block', marginTop: '4px', padding: '4px 8px', backgroundColor: '#f4f4f4', borderRadius: '4px', fontSize: '0.8rem', color: '#c0392b', wordBreak: 'break-all' }}>
                      https://sf-tech-debt-assessor-production.up.railway.app/auth/callback
                    </code>
                  </>,
                  <>Under <strong>OAuth Scopes</strong>, add: <em>Access and manage your data (api)</em> and <em>Perform requests on your behalf at any time (refresh_token, offline_access)</em></>,
                  <>Click <strong>Save</strong> — wait ~10 minutes for Salesforce to activate it</>,
                  <>Go back to the External Client App → <strong>View Consumer Details</strong> to retrieve your <strong>Consumer Key</strong> (Client ID) and <strong>Consumer Secret</strong></>,
                ].map((step, i) => (
                  <li key={i} style={{ marginBottom: '8px' }}>{step}</li>
                ))}
              </ol>

              {/* Option B */}
              <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#032D60', borderBottom: '2px solid #0070D2', paddingBottom: '6px' }}>
                Option B — Connected App (older orgs)
              </h4>
              <ol style={{ margin: '0 0 20px', paddingLeft: '20px' }}>
                {[
                  <>Log in as an Administrator → <strong>Setup → App Manager → New Connected App</strong></>,
                  <>Fill in: <strong>App Name:</strong> SF Tech Debt Assessor · <strong>API Name:</strong> SF_Tech_Debt_Assessor · <strong>Contact Email:</strong> your email</>,
                  <>Check <strong>Enable OAuth Settings</strong></>,
                  <>Set <strong>Callback URL</strong> to:<br />
                    <code style={{ display: 'inline-block', marginTop: '4px', padding: '4px 8px', backgroundColor: '#f4f4f4', borderRadius: '4px', fontSize: '0.8rem', color: '#c0392b', wordBreak: 'break-all' }}>
                      https://sf-tech-debt-assessor-production.up.railway.app/auth/callback
                    </code>
                  </>,
                  <>Under <strong>Selected OAuth Scopes</strong>, add: <em>Access and manage your data (api)</em> and <em>Perform requests on your behalf at any time (refresh_token, offline_access)</em></>,
                  <>Click <strong>Save</strong> — wait ~10 minutes for Salesforce to activate the app</>,
                  <>Go back to the Connected App → <strong>Manage Consumer Details</strong> to retrieve your <strong>Consumer Key</strong> (Client ID) and <strong>Consumer Secret</strong></>,
                ].map((step, i) => (
                  <li key={i} style={{ marginBottom: '8px' }}>{step}</li>
                ))}
              </ol>

              {/* Permissions */}
              <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#032D60', borderBottom: '2px solid #0070D2', paddingBottom: '6px' }}>
                Permissions required
              </h4>
              <p style={{ margin: '0 0 6px' }}>The user who authenticates must have:</p>
              <ul style={{ margin: '0 0 20px', paddingLeft: '20px' }}>
                {['API Enabled (profile setting)', 'View Setup and Configuration', 'Modify Metadata Through Metadata API Functions (for full results)', 'System Administrator profile grants all of the above'].map((p, i) => (
                  <li key={i} style={{ marginBottom: '4px' }}>{p}</li>
                ))}
              </ul>

              {/* Troubleshooting */}
              <div style={{ backgroundColor: '#fef9e7', borderRadius: '8px', padding: '14px 16px', border: '1px solid #f9e4a0' }}>
                <p style={{ margin: '0 0 8px', fontWeight: 600, color: '#b8860b' }}>Troubleshooting</p>
                <p style={{ margin: '0 0 6px' }}>
                  <strong>redirect_uri_mismatch</strong> — the Callback URL in your app doesn't match. Update it to exactly the URL above, save, and wait ~10 min.
                </p>
                <p style={{ margin: 0 }}>
                  <strong>Trailhead Playground URL format:</strong> <code style={{ fontSize: '0.8rem', color: '#c0392b' }}>https://orgname-dev-ed.trailblaze.my.salesforce.com</code>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── CATEGORY CHECKS MODAL ── */}
      {selectedCategory && (
        <div
          onClick={() => setSelectedCategory(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '24px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              backgroundColor: 'white',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '560px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Modal header */}
            <div style={{
              padding: '20px 24px 16px',
              borderBottom: '1px solid #f0f0f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexShrink: 0,
            }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 700, color: '#1a2332' }}>
                  {CATEGORIES.find(c => c.name === selectedCategory)?.icon} {selectedCategory}
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#7f8c8d' }}>
                  {modalChecks.length} check{modalChecks.length !== 1 ? 's' : ''} · click backdrop or press Esc to close
                </p>
              </div>
              <button
                onClick={() => setSelectedCategory(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '1.4rem',
                  cursor: 'pointer',
                  color: '#aaa',
                  lineHeight: 1,
                  padding: '0 0 0 16px',
                  flexShrink: 0,
                }}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {/* Severity legend */}
            <div style={{
              padding: '10px 24px',
              borderBottom: '1px solid #f0f0f0',
              display: 'flex',
              gap: '12px',
              flexShrink: 0,
            }}>
              {(['critical', 'high', 'medium', 'low'] as Severity[]).map(sev => (
                <div key={sev} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{
                    display: 'inline-block',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: SEVERITY_COLORS[sev].color,
                  }} />
                  <span style={{ fontSize: '0.7rem', color: '#888' }}>{SEVERITY_COLORS[sev].label}</span>
                </div>
              ))}
            </div>

            {/* Check list */}
            <div style={{ overflowY: 'auto', padding: '8px 24px 20px', flexGrow: 1 }}>
              {modalChecks.map((check, idx) => {
                const sc = SEVERITY_COLORS[check.severity];
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      padding: '9px 0',
                      borderBottom: idx < modalChecks.length - 1 ? '1px solid #f5f5f5' : 'none',
                    }}
                  >
                    <span style={{
                      flexShrink: 0,
                      marginTop: '1px',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      letterSpacing: '0.03em',
                      textTransform: 'uppercase',
                      backgroundColor: sc.bg,
                      color: sc.color,
                      whiteSpace: 'nowrap',
                    }}>
                      {sc.label}
                    </span>
                    <span style={{ fontSize: '0.85rem', color: '#2c3e50', lineHeight: 1.4 }}>
                      {check.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: '20px', fontSize: '0.75rem', color: '#c4c9d4' }}>
        Independent tool — not affiliated with or endorsed by Salesforce, Inc.
      </div>
    </div>
  );
};
