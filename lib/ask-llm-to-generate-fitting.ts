import { mkdirSync, readFileSync } from 'fs';
import path from 'path';
import OpenAI, { toFile } from 'openai';
import { fileURLToPath } from 'url';
import { pickReferencePhoto } from './pick-reference-photo.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const referencePhotosDir = path.join(projectRoot, 'reference-photos');

mkdirSync(referencePhotosDir, { recursive: true });

/** Imported in `controllers/receive-image.ts`. */
export async function askLlmToGenerateFitting(
  clothingImagePath: string,
  clothingMimeType: string,
  userPhoto?: { path: string; mimeType: string },
) {
  if (!process.env.OPENAI_API_KEY?.trim()) throw new Error('OPENAI_API_KEY is not set');

  const referencePhoto = userPhoto ?? pickReferencePhoto(referencePhotosDir);

  if (userPhoto) console.log('Reference photo using camera upload:', userPhoto.path);

  const openai = new OpenAI();

  const imagePrompt = 'La primera imagen soy yo y la segunda es una ropa que me gustaría comprarme. Muéstrame cómo me quedaría el outfit completo con todos los accesorios. Respeta la forma de mi cuerpo de la primera imagen — proporciones, complexión y silueta — para que el calce sea realista y no parezca el cuerpo del modelo de la referencia de ropa.';
  // pelo: 'La primera imagen soy yo y la segunda es un corte de pelo que me gustaría hacerme. Muéstrame cómo me quedaría.',
  // de a dos: 'La primera imagen soy yo y un amigo y la segunda es una ropa que nos gustaría usar en un evento. Muéstrame cómo nos quedaría el outfit completo con todos los accesorios. Respeta la forma de nuestros cuerpos de la primera imagen — proporciones, complexión y silueta — para que el calce sea realista y no parezca el cuerpo del modelo de la referencia de ropa.',
  const referenceImages = await Promise.all([
    toFile(readFileSync(referencePhoto.path), path.basename(referencePhoto.path), { type: referencePhoto.mimeType }),
    toFile(readFileSync(clothingImagePath), path.basename(clothingImagePath), { type: clothingMimeType }),
  ]);
  const imageOptions = {
    model: 'gpt-image-2.6-flare' as const,
    prompt: imagePrompt,
    size: '1024x1024' as const,
    // Low quality is set to make generation faster.
    quality: 'low' as const,
    output_format: 'png' as const,
    n: 1 as const,
  };

  const generationStartedAt = performance.now();

  try {
    const response = await openai.images.edit({
      ...imageOptions,
      image: referenceImages,
    });

    const imageBase64 = response.data?.[0]?.b64_json;

    if (!imageBase64) throw new Error('No generated image returned from OpenAI');

    return `data:image/png;base64,${imageBase64}`;
  } finally {
    const generationDurationSeconds = ((performance.now() - generationStartedAt) / 1000).toFixed(2);
    console.log(`OpenAI image edit took ${generationDurationSeconds}s`);
  }
}
