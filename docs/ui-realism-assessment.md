# UI realism and localization assessment

Assessment date: 20 October 2026.

## Conclusion

Northstar 112 is a credible **AI-assistance concept and demonstration**, not a close reproduction of a complete operational emergency-dispatch workstation or hospital EHR.

The strongest similarities are task-oriented panels, structured information, source-linked guidance, uncertainty indicators, resource recommendations, human approval, incident drafts, and an audit timeline. The executive dashboard is recognizable as a management/reporting view.

The main difference is not the dark colour scheme. It is operational completeness: a real work queue, persistent incident context, telephony controls, an integrated map and resource status, efficient incident editing, multiple concurrent incidents, handoff, and validated exception handling. The existing scenario selector is a test catalogue, not an operational queue.

For a presentation, describe this as an **assistive workspace alongside or integrated into the agency's existing call-taking/CAD system**. Do not present it as ERICA, a certified clinical system, or an operational replacement.

## Research method and limits

Compared public, primary-source product documentation and implementation documentation with the demo's actual React components, API workflow, and browser behavior. Sources were accessed on the assessment date.

This is a workflow and interface-pattern assessment, not an installed-system usability study or pixel-for-pixel comparison. Public vendor descriptions are weaker evidence than detailed component documentation. We did not access hospital deployments, patient records, proprietary configurations, or protected product screens. ERICA's official site returned an access challenge, and the available Epic page did not establish a specific emergency-department screen; neither is used to claim verified visual similarity.

No proprietary screen design or clinical protocol has been copied.

## Comparison across systems

| System / source | Publicly verifiable evidence | Comparison with Northstar |
|---|---|---|
| **OpenMRS O3 patient chart** [1, 2] | Documents a patient banner with identifiers, demographics, visit indicators, expandable contacts, and chart widgets for notes, forms, observations, orders, and tasks. These are concrete UI modules, not only marketing claims. | Structured facts, records, and guidance have a plausible panel-based structure. However, Northstar lacks an always-visible incident identity/context banner and editable chart-like workflow. An ERC assistant should adapt the context pattern to calls/incidents, not copy irrelevant hospital fields. |
| **OpenMRS O3 service queues** [3] | Documents an Active Visits table, waiting-time metrics, priority/status changes, current/previous visit context, and service/room queues. | Northstar's scenario rail and latest-50 saved-call selector are not a queue. They do not show waiting work, elapsed waits, ownership, priority or concurrent active incidents. Do not label them a real dispatch worklist. |
| **Oracle Health clinical suite** [4] | Describes access to clinical information, workflow-integrated documentation, document storage/retrieval, and association with the correct patient record. This is product-level evidence, not verification of a particular FirstNet screen. | Structured documentation, editable independent record review, saved history and integrated continuous speech now support a coherent POC journey. These are not evidence of equivalent clinical documentation quality, completeness, interoperability or a visual match to Oracle Health. |
| **Octave OnCall Dispatch, formerly HxGN OnCall Dispatch** [5] | Describes CAD incident management across PSAP/control-room/mobile roles, dispatcher workflow, resource management, geocoding and routing. The current product page explains the rebranding. | Location candidates, eligible units and explicit human dispatch approval fit a CAD-assistance concept. Northstar has no integrated geospatial map, live unit feed, real telephony or actual dispatch interface. Vendor statements do not prove equivalent performance. |
| **OpenEMR** [6] | The official project documentation identifies integrated EHR/practice management, scheduling and internationalization. This source verifies product scope, not the appearance of a specific screen. | Illustrates why native-language interface support and coherent records matter. Northstar is deliberately much narrower than a full EHR; billing, prescribing and hospital-wide chart functions should not be added merely for visual realism. |
| **NHS design system** [7, 8] | Describes key-value summaries, contextual actions, clear warning headings, and warnings that do not rely on colour alone. This is reusable healthcare design guidance, not a dispatch-system specification. | Source-linked fact cards and explicit warning text are appropriate. Clinical safety requires testing contrast, keyboard use, focus, comprehension and alert burden with operators; a polished theme or translated labels do not establish compliance. |

## Current demo: what is convincing and what is not

### Convincing as an assistive POC

- A common workspace brings together transcript, extracted facts, approved-protocol references, location and proposed resources.
- Confirmation/conflict states and visible source references support review rather than blind acceptance.
- Dispatch approval is a real server-checked simulation action, not just an animated button.
- Manual fallback, incident drafts, persisted decisions and JSON export make the workflow inspectable.
- The business demonstration and executive/evaluation views are useful for stakeholder explanation, provided synthetic labels remain visible.

### Not yet equivalent to an operational workstation

- **Worklist:** the left rail contains scenarios, not live incidents. Saved history is not an operational call queue.
- **Persistent context:** no dedicated always-visible incident/call identifier, incident ownership, handoff state or operational timer.
- **Telephony and location:** continuous microphone recognition/translation now feeds saved synthetic calls, with optional synthetic recording. The one-phrase test remains separate. There is still no operational telephony, recording infrastructure, integrated map or live positioning feed.
- **Resource status:** ranked resources are scenario fixtures, not continuously refreshed dispatch-system data.
- **Editing and exceptions:** editable record fields, uncertainty acknowledgement, separate review, source-linked confirmations and reasoned rejection/alternative choice are now implemented. Qualified operator studies and operational handoff/collaboration remain absent.
- **Density:** large cards, role experimentation and a prominent speech test panel suit a demonstration more than a focused, high-throughput operator desktop.
- **Identity and collaboration:** simulated roles are not enterprise authentication, case ownership, multi-operator coordination or verified handoff.
- **Accessibility and human factors:** no formal operator study, clinical validation, complete accessibility audit or national-language review has been completed.

These are observed gaps, not reasons to invent fake production controls or change emergency-service responsibilities.

## Update: the operator workstation

The product now has a second, separate way in: a **112 operator workstation** (see [operator-workstation.md](operator-workstation.md)). It was built to close the gaps above for a simulated shift, on the same API, without inventing production controls. The assessment above describes the guided demo; this table records what changed for the workstation.

| Gap | In the workstation | Still open |
|---|---|---|
| Worklist | A work queue of waiting, own and recent contacts with waiting times, priority stripe, channel, language, a *Next* marker, overflow to another centre and one-key answering | The queue is a seeded simulation, not fed by telephony or ERICA |
| Persistent context | A call header that always shows what the call is about, the incident number, address, caller, language and timer; a phase line that follows the official 112 process; a call strip on the other pages | Case ownership and handoff between operators; a single operator is simulated |
| Telephony and location | Clearly labelled *Simulated* in the status bar; a schematic incident plot and a Finland outline with candidate addresses, labelled *Schematic* | Operational telephony, recording, positioning feed and an integrated map |
| Resource status | Fleet availability in the queue pane, a Units page, one recommended unit with ETA and a two-step alert; the other units show a state and a reason | The fleet and ETAs are scenario data; there is no live resource feed |
| Editing and exceptions | Facts are confirmed in one keystroke; every uncertain item must be acknowledged before the record is closed; alternatives and rejection need a written reason | Qualified operator studies; multi-operator coordination |
| Density | Three-column desk without explanatory text, 12 px minimum, designed for 1920×1080 and tested down to 1280×800, with a pane bar below 1200 px | Validation of density and alert salience with Finnish emergency-response personnel |
| Identity | A fixed operator profile for the shift | Enterprise authentication |
| Accessibility and human factors | axe-core clean on the screens tested, contrast tested as data, keyboard flow, visible focus, reduced motion, Finnish and Swedish | A formal operator study, complete accessibility audit and national-language review |

The statements above are about interface behaviour. They are not evidence that the workstation is validated for operational use.

## Priorities before claiming operational resemblance

1. Add an incident-context strip using actual session state, and a real worklist only when an appropriate incident/queue contract exists.
2. Separate laboratory/speech-test controls from the main operational task flow.
3. Complete operator correction, rejection-with-reason, review and handoff journeys, preserving source and audit evidence.
4. Integrate approved telephony, recording, geospatial and resource-status adapters; keep simulated surfaces clearly identified until then.
5. Validate information density, keyboard/focus behavior, alert salience, concurrency and degraded operation with Finnish emergency-response personnel.
6. Obtain qualified Finnish and Finland-Swedish terminology review and accessibility testing before a controlled pilot.

Do not add hospital-only functions outside [the agreed scope](../scope.md) simply to make the screen resemble an EHR.

## Localization delivered with this assessment

- Explicit **Suomi / Svenska / English** selector, with a browser-persisted preference; English remains the default.
- Finnish and Finland-Swedish interface text across Operations, Business demo, Executive, Evaluation, Assurance and Roles, including speech-demo controls, saved-call controls, scenario-catalog headings and descriptions, status labels and role/agent descriptions.
- Locale-aware dates, times, numbers and currency presentation, and the matching document language for assistive technology.
- Source statements, clinical/protocol text, identifiers, record contents and original audit messages remain in their recorded language. Selecting a UI language does not translate, overwrite or re-save that evidence.
- UI language is independent of the speech-recognition language. Finnish/Swedish UI availability is not proof of speech/translation accuracy, Sámi support, language fairness or clinical validation.
- The UI explicitly states that translations are demonstration text, not clinically validated terminology. Browser-storage failure is reported rather than silently claiming the preference was saved.

## Implementation validation

- Initial localization validation passed TypeScript checks, 39 tests across eight files, and the production build. The later implementation loop expands regression coverage for continuous speech, review, recording, gaps and recovery.
- Initial localization browser checks covered all six views in all three languages at desktop, tablet and mobile widths (54 layout combinations). No page-level horizontal overflow was observed at that baseline.
- Browser checks verify that changing the interface language leaves the saved call state unchanged and that the chosen language survives a reload.
- Implementation-loop browser regression repeated all 54 view/language/width combinations and added nine populated record-review layouts without horizontal overflow. Keyboard-driven approve/edit/uncertainty-review/acceptance and failed-provider call closure were exercised. Internal tabs retain the capture component; global workspace/role switching is blocked until the live call closes.
- The supplied business-case/stakeholder narrative and unvalidated value targets are localized in EN/FI/SV. Eighteen additional browser layout checks covered its collapsed/expanded state at 390/768/1440-pixel viewport widths without page-level overflow. These were programmatically navigated layout checks, not new operator-usability or keyboard-journey evidence.
- These checks establish interface behavior, not clinical translation quality, complete accessibility compliance or operational usability.

## Sources

1. [OpenMRS patient chart: documented modules](https://github.com/openmrs/openmrs-esm-patient-chart#readme).
2. [OpenMRS patient banner](https://github.com/openmrs/openmrs-esm-patient-chart/tree/main/packages/esm-patient-banner-app#readme).
3. [OpenMRS service queues](https://github.com/openmrs/openmrs-esm-patient-management/tree/main/packages/esm-service-queues-app#readme).
4. [Oracle Health clinical suite](https://www.oracle.com/health/clinical-suite/).
5. [Octave OnCall Dispatch](https://www.octave.com/products/public-safety-physical-security/oncall/dispatch).
6. [OpenEMR official project documentation](https://github.com/openemr/openemr#readme).
7. [NHS summary lists and contextual actions](https://service-manual.nhs.uk/design-system/components/summary-list).
8. [NHS warning-callout guidance and research](https://service-manual.nhs.uk/design-system/components/warning-callout).
