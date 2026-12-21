# Gaelg AI

Language technology for Manx Gaelic (Gaelg): speech synthesis, speech recognition, translation and transcript timestamping, served at gaelgai.im.

## Language

**Engine**:
A model the platform loads once and keeps in memory to serve requests: **Orry**, Manx ASR, English ASR or Translation.
_Avoid_: model (when the served unit is meant), service, backend

**Tool**:
A capability that runs as a separate job per request rather than as a resident **Engine**. The **Timestamper** is the only one.
_Avoid_: engine (for the Timestamper)

**Timestamper**:
The **Tool** that aligns a Manx recording with its transcript to word or phrase level.
_Avoid_: aligner

**Orry**:
The platform's single synthesis voice: one model that speaks Manx and the **English spans** within Manx text.
_Avoid_: v2, TTS (as a name for the voice)

**Normaliser**:
The part of an **Orry** release that turns raw text into speakable words and marks each stretch as Manx or English.
_Avoid_: preprocessor, cleaner

**Manx detector**:
The character-trigram model (from manx-reader, built on the Manx Corpus) that decides sentence by sentence whether text is Manx, and splits out quotes and clauses of the other language. Names are read in English unless they are Manx: one of Learn Manx's place names that isn't an English form (Port Erin is English; Purt Chiarn is Manx), a Manx name form, or (in a Manx sentence) spelt clearly Manx. It runs before the **Normaliser**.
_Avoid_: language ID, classifier (as a name)

**English span**:
A stretch of input text that the **Manx detector** or the **Normaliser** marks as English rather than Manx; **Orry** speaks it in the same voice.
_Avoid_: English part, code-switch
