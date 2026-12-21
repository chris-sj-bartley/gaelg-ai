"""Fake engines: the same interfaces as backend.engines, no models."""
import time

from backend.engines import Registry, Synthesizer, Transcriber, Translator


class FakeSynthesizer(Synthesizer):
    def __init__(self, delay=0.0, fail=None):
        super().__init__()
        self.delay, self.fail, self.calls = delay, fail, []
        self.encoded_calls = []
        self.supports_encoded = False

    def load(self):
        pass

    def synthesize(self, text, speed, output_path):
        self.calls.append((text, speed))
        time.sleep(self.delay)
        if self.fail:
            raise RuntimeError(self.fail)
        with open(output_path, "wb") as f:
            f.write(b"RIFF fake wav")

    def synthesize_encoded(self, x, english_mask, speed, output_path):
        self.encoded_calls.append((x, english_mask, speed))
        time.sleep(self.delay)
        if self.fail:
            raise RuntimeError(self.fail)
        with open(output_path, "wb") as f:
            f.write(b"RIFF fake wav")


class FakeTranscriber(Transcriber):
    def __init__(self, transcript="moghrey mie", delay=0.0):
        super().__init__()
        self.transcript, self.delay = transcript, delay

    def load(self):
        pass

    def transcribe(self, audio_path):
        time.sleep(self.delay)
        return self.transcript


class FakeTranslator(Translator):
    def __init__(self, delay=0.0):
        super().__init__()
        self.delay = delay

    def load(self):
        pass

    def translate(self, direction, text):
        time.sleep(self.delay)
        return f"[{direction}] {text}"


class BrokenEngine(Synthesizer):
    def load(self):
        raise RuntimeError("CUDA out of memory")


def loaded_registry(**overrides):
    """A registry of ready fakes; pass e.g. tts=FakeSynthesizer(delay=1) to swap one."""
    engines = {
        "tts": FakeSynthesizer(),
        "asr": FakeTranscriber(),
        "asr_en": FakeTranscriber("good morning"),
        "mt": FakeTranslator(),
    }
    engines.update(overrides)
    registry = Registry(engines)
    registry.load_all()
    return registry
