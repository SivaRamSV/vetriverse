"""Natural voices for the town's people, from Google, on the brain (never in the browser).

Each person always has the same voice, whatever language they reply in:
- First choice: Gemini's own speech (the TTS-capable Gemini model), which reads Tamil, Tanglish and English
  naturally and can be told how to sound ("a warm, middle-aged shopkeeper from a small coastal town").
- Second choice: Google Cloud Text-to-Speech Chirp 3 HD voices for Tamil (ta-IN), same voice names.
Both use the gcloud login the brain already has for Gemini. If neither works, the page falls back to the
computer's own voices and says so.
"""
from __future__ import annotations

import re
import base64
import io
import json
import logging
import os
import threading
import urllib.request
import wave
from collections import OrderedDict

log = logging.getLogger("town")

# who -> (voice name, how they sound)
VOICES = {
    "annachi": ("Charon", "a warm, unhurried, middle-aged Tamil shopkeeper from a small coastal town"),
    "raja": ("Puck", "a cheerful 23-year-old Tamil shop boy, quick and friendly"),
    "mani": ("Fenrir", "a lively 26-year-old Tamil delivery boy, casual and upbeat"),
    "selvam": ("Orus", "a calm, steady 41-year-old Tamil godown worker"),
    "guide": ("Iapetus", "a friendly, clear guide, gentle and a little playful"),
}
TTS_MODELS = [m for m in [os.environ.get("TOWN_TTS_MODEL"), "gemini-2.5-flash-tts", "gemini-2.5-flash-preview-tts",
                          "gemini-2.5-pro-tts"] if m]


# the hellos the page says by itself, word for word; only the visitor's name changes
GREETING = re.compile(r"(Vanakkam|Vaanga) [\w .'-]{1,24}! (" + "|".join(re.escape(g) for g in (
    "Naan Raja, packing ellam naan dhaan. Enna therinjikkanum?", "Naan Mani, delivery boy. Kelunga!",
    "Naan Selvam, indha godown en poruppu. Enna venum?", "Enna venum? Arisi, paruppu, ennai… ellam irukku.")) + ")")


class Voice:
    def __init__(self, model):
        self.model = model                     # the brain's GeminiModel (for its login and project), or None
        self.cache: OrderedDict = OrderedDict()
        self.allowed: OrderedDict = OrderedDict()   # texts the brain itself said recently: only those are spoken
        self.pending: dict = {}
        self.how = None                        # what worked last time: ("gemini", model name) or ("cloud", None)
        self.lock = threading.Lock()

    def remember(self, text):
        """Called for every reply the brain sends, so /speak can't be used to voice arbitrary text."""
        with self.lock:
            self.allowed[text.strip()] = True
            while len(self.allowed) > 400:
                self.allowed.popitem(last=False)

    def may_speak(self, text):
        t = text.strip()
        with self.lock:
            return t in self.allowed or bool(GREETING.fullmatch(t))

    # ---------- the Google calls ----------
    def _token(self):
        m = self.model
        with m._login:
            if not m.credentials.valid:
                m.refresh()
            return m.credentials.token

    def _project(self):
        return self.model.url.split("/projects/", 1)[1].split("/", 1)[0]

    def _post(self, url, body, extra=None):
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={
            "authorization": f"Bearer {self._token()}", "content-type": "application/json", **(extra or {})})
        with urllib.request.urlopen(req, timeout=40) as r:
            return json.loads(r.read())

    def _gemini(self, name, who, text):
        voice, style = VOICES[who]
        base = self.model.url.rsplit("/models/", 1)[0]
        data = self._post(f"{base}/models/{name}:generateContent", {
            "contents": [{"role": "user", "parts": [{"text": f"Say this naturally, as {style}, in the language it is written in:\n{text}"}]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}})
        part = next(p for p in data["candidates"][0]["content"]["parts"] if p.get("inlineData"))
        raw, mime = base64.b64decode(part["inlineData"]["data"]), part["inlineData"].get("mimeType", "")
        if "wav" in mime or "mp3" in mime or "mpeg" in mime:
            return raw, mime
        rate = int(mime.split("rate=")[1].split(";")[0]) if "rate=" in mime else 24000   # raw 16-bit PCM: wrap it as WAV
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(raw)
        return buf.getvalue(), "audio/wav"

    def _cloud(self, who, text):
        voice, _ = VOICES[who]
        data = self._post("https://texttospeech.googleapis.com/v1/text:synthesize", {
            "input": {"text": text}, "voice": {"languageCode": "ta-IN", "name": f"ta-IN-Chirp3-HD-{voice}"},
            "audioConfig": {"audioEncoding": "MP3"}}, {"x-goog-user-project": self._project()})
        return base64.b64decode(data["audioContent"]), "audio/mpeg"

    def prepare(self, who, text):
        """Start making the audio as soon as the reply exists, so it's ready when the page asks for it."""
        if self.model and who in VOICES and text:
            threading.Thread(target=lambda: self._safe(who, text), daemon=True).start()

    def _safe(self, who, text):
        try:
            self.speak(who, text)
        except Exception:
            pass

    def speak(self, who, text):
        """Returns (audio bytes, mime type), or raises with the reason."""
        if who not in VOICES:
            raise ValueError("no such person")
        if not self.model:
            raise RuntimeError("no Google login on the brain")
        key = (who, text)
        with self.lock:
            if key in self.cache:
                self.cache.move_to_end(key)
                return self.cache[key]
            busy = self.pending.get(key)
            if not busy:
                self.pending[key] = threading.Event()
        if busy:                       # already being made (by prepare): wait for it instead of making it twice
            busy.wait(30)
            with self.lock:
                if key in self.cache:
                    return self.cache[key]
            raise RuntimeError("voice not ready")
        try:
            return self._make(who, text, key)
        finally:
            with self.lock:
                self.pending.pop(key).set()

    def _make(self, who, text, key):
        # fastest first: Chirp 3 HD answers in well under a second; Gemini speech is richer but slower
        tries = ([self.how] if self.how else []) + [("cloud", None)] + [("gemini", m) for m in TTS_MODELS]
        last = None
        for how in dict.fromkeys(tries):
            try:
                audio = self._gemini(how[1], who, text) if how[0] == "gemini" else self._cloud(who, text)
                if self.how != how:
                    log.info("Voices: using %s %s", how[0], how[1] or "Text-to-Speech (Chirp 3 HD)")
                self.how = how
                with self.lock:
                    self.cache[key] = audio
                    while len(self.cache) > 300:
                        self.cache.popitem(last=False)
                return audio
            except Exception as e:
                detail = e.read().decode(errors="replace")[:200] if hasattr(e, "read") else str(e)
                last = f"{how[0]} {how[1] or ''}: {detail}"
                log.info("Voices: %s didn't work (%s)", how[0] + (" " + how[1] if how[1] else ""), detail)
        raise RuntimeError(last or "no voice worked")
