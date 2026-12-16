"""Shared compatibility for optional local text inference."""


def prepare_text_imports():
    from transformers import utils

    # Some environments have an incompatible optional torchaudio binary.
    # This inference path uses only text, so skip audio support in this process.
    if getattr(utils, "is_torchaudio_available", lambda: False)():
        try:
            import torchaudio  # noqa: F401
        except (OSError, ImportError):
            utils.is_torchaudio_available = (
                utils.import_utils.is_torchaudio_available
            ) = lambda: False
