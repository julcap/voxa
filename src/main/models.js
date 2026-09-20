// Catalog of open-weight models. Weights are fetched once (no user data is ever
// sent) and can instead be copied into the models folder for air-gapped installs.
const path = require('path');
const { modelsDir } = require('./paths');

const HF = 'https://huggingface.co';

const STT_MODELS = {
  turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin`, note: 'Best accuracy/speed, multilingual (~570 MB)' },
  small: { file: 'ggml-small-q5_1.bin', url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin`, note: 'Good, multilingual (~190 MB)' },
  base: { file: 'ggml-base-q5_1.bin', url: `${HF}/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin`, note: 'Fast, lower accuracy (~60 MB)' },
};
const VAD_MODEL = { file: 'ggml-silero-v5.1.2.bin', url: `${HF}/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin` };

const modelPath = (file) => path.join(modelsDir(), file);

module.exports = { STT_MODELS, VAD_MODEL, modelPath };
