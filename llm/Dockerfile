# Local LLM for JeevanDhaara: llama.cpp server running Gemma 3 1B Instruct (4-bit Q4_K_M, 806 MB).
# The model is public (no token needed) and is downloaded at BUILD time, so `docker compose up --build` is all it
# takes, and at run time the container needs no internet and no API key.
FROM ghcr.io/ggml-org/llama.cpp:server

RUN mkdir -p /models \
 && curl -fL --retry 5 --retry-delay 3 -o /models/gemma-3-1b-it-Q4_K_M.gguf \
    https://huggingface.co/bartowski/google_gemma-3-1b-it-GGUF/resolve/main/google_gemma-3-1b-it-Q4_K_M.gguf

EXPOSE 8080
ENTRYPOINT ["/app/llama-server"]
# Gemma's recommended sampling: --temp 1.0 --top-k 64 --top-p 0.95
CMD ["-m", "/models/gemma-3-1b-it-Q4_K_M.gguf", "--host", "0.0.0.0", "--port", "8080", "--temp", "1.0", "--top-k", "64", "--top-p", "0.95", "-c", "4096", "-np", "2", "--alias", "gemma-3-1b-it"]
