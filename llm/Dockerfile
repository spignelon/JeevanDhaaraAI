# Local LLM for JeevanDhaara: llama.cpp server running Qwen2.5 1.5B Instruct (4-bit Q4_K_M, 986 MB).
# The model is public (no token needed) and is downloaded at BUILD time, so `docker compose up --build` is all it
# takes, and at run time the container needs no internet and no API key.
FROM ghcr.io/ggml-org/llama.cpp:server

RUN mkdir -p /models \
 && curl -fL --retry 5 --retry-delay 3 -o /models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
    https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf

EXPOSE 8080
ENTRYPOINT ["/app/llama-server"]
# Sampling follows Qwen's recommendation (temp 0.7, top-k 20, top-p 0.8).
CMD ["-m", "/models/qwen2.5-1.5b-instruct-q4_k_m.gguf", "--host", "0.0.0.0", "--port", "8080", "--temp", "0.7", "--top-k", "20", "--top-p", "0.8", "-c", "4096", "-np", "2", "--alias", "qwen2.5-1.5b-instruct"]
