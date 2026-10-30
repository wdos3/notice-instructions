# Evaluating VisNotice with students and source reviewers

This protocol supports the next study. No participant results are claimed here.

## Importance policy study

The current implementation has no user profile. Its three levels describe source-stated obligations, critical details, opportunities, and supported nonessential background; they must not be reported as personalized relevance predictions. Record the exact `notice-evidence-v1` policy, model, prompt/schema versions, and source certainty independently.

Have Korean-proficient reviewers adjudicate the extracted facts and source-stated obligations. Evaluate important items placed in green, unnecessary red labels, uncertain/review frequency, explanation comprehension, and time to find a next action. Preserve disagreements. Use separate development and held-out notices, including mixed independent activities, optional application requirements, mandatory notices, missing audience information, unreadable dates, and purely informational background. No validated threshold, participant result, or accuracy score is claimed here.

When profiles are added later, collect student judgments for notice/profile pairs and compare generic classification, profile-conditioned model classification, and explicit criteria. Test targeted clarification separately. Interest judgments belong to users; source interpretation belongs to qualified source review. Do not treat these as one universal ground truth.

## Source review

Before opening model outputs, two proficient Korean readers independently annotate readable facts in a varied set of notices. Retain disagreements and unreadable regions for adjudication rather than forcing a guessed answer. Include dense tables, phone glare/perspective, independent activities, alternative dates, later-stage documents, notices without application instructions, and ambiguous printed counts.

Score literal extraction, English meaning, critical-fact coverage, uncertainty, and action relationships separately. Preserve the exact date/year/time, score/grade pair, monetary unit/cap, negation, AND/OR requirement, application channel, document phase, and contact. A quote supplied by the model is not independent evidence. Correct source annotations when original-resolution inspection contradicts them; retain an audit trail.

Blind model/layout labels where practical. Include rejected entire outputs in the application reliability denominator. An accepted JSON response does not establish that its facts or diagrams are correct.

## Student tasks

Randomize the existing and revised layouts across matched notices. Keep the underlying facts identical when comparing layouts, so extraction variation is not mistaken for a visual-design effect. Ask students to:

1. Identify the application deadline or event time, including uncertainty.
2. Decide whether a stated student profile meets the eligibility conditions.
3. Identify the application method and first action.
4. Select the required documents and when each is due.
5. Distinguish alternative/optional activities from mandatory stages.
6. Find a contact and check one important detail against the original photo.

Record task correctness, completion time, source checks, scroll distance, and the student's explanation. Define accepted answers before testing. Do not use shorter wording as a substitute for comprehension or reward guessing an unavailable answer.

## Physical-device checks

Test actual Android Chrome and iOS Safari on HTTPS: rear-camera capture, small print, full-frame resolution, orientation, glare, gallery formats, permission recovery, editing, cancel/retake, saved progress, backup/import, and offline reopening after a successful online installation.

Measure from selecting/capturing a photo to a usable rendered result. Record browser/device, image bytes and dimensions, preparation/upload time, provider/validation time, render time, failure category, returned model/effort/tier, reported token usage, and configured cost estimate. Keep estimates unavailable where billing inputs are unknown.

## Privacy

Obtain consent before retaining participant photos, answers, or timings. Prefer public notices and anonymized tasks. Explicitly chosen local backups contain source photos and extracted information; they must be handled as private documents. Store participant artifacts outside Git and deployment uploads. Operational logs contain only bounded request IDs, categories, durations, and status, without images or notice text.

## Release criteria

Predefine acceptable critical-error and task-success thresholds for the intended research population. Review failures by category before changing the prompt, model, image preparation, or layout. Repeat relevant tasks after a change. Report the corpus, exclusions, adjudication method, sample size, and uncertainty alongside results; do not manufacture an overall accuracy percentage from incomparable measures.
