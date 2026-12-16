import type { APIRoute } from "astro";
import { getProjects, getSiteCopy } from "../data/site";

// /llms.txt (https://llmstxt.org): resumen en Markdown para que asistentes como
// ChatGPT, Perplexity o Claude entiendan rápido quién es Rodrigo Rey y qué hizo.
// Se arma desde src/data/site.ts, así no queda desactualizado respecto al sitio.
export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL("https://rodrigorey.info");
  const abs = (path: string) => new URL(path, base).toString();
  const es = getSiteCopy("es");
  const en = getSiteCopy("en");
  const formatDate = (value: string | null) => value ?? "presente";

  const lines = [
    "# Rodrigo Rey",
    "",
    `> ${es.meta.description}`,
    "",
    `${es.about.intro} ${es.about.description}`,
    "",
    "- Ubicación: Montevideo, Uruguay",
    `- Rol: ${es.hero.role} (${es.hero.years})`,
    `- Tecnologías principales: ${es.about.primaryTechnologies.join(", ")}`,
    `- Otras tecnologías: ${es.about.moreTechnologies.join(", ")}`,
    "- Idiomas del sitio: español e inglés",
    `- Contacto: formulario en ${abs("/es/#contact")} o rodrigorey2005@gmail.com`,
    "",
    "## Experiencia",
    "",
    ...es.experience.items.map(
      (item) =>
        `- ${item.role} en ${item.company} (${item.startDate} – ${formatDate(item.endDate)}): ${item.description}`,
    ),
    "",
    "## Proyectos",
    "",
    ...getProjects("es").map((project) => {
      const stack = project.stack?.length ? ` Tecnologías: ${project.stack.join(", ")}.` : "";
      return `- [${project.title}](${abs(project.href)}): ${project.summary}${stack} Sitio: ${project.website}`;
    }),
    "",
    "## Páginas",
    "",
    `- [Inicio en español](${abs("/es/")}): ${es.meta.description}`,
    `- [Home in English](${abs("/en/")}): ${en.meta.description}`,
    "",
    "## Perfiles",
    "",
    "- [GitHub](https://github.com/RodReBer)",
    "- [LinkedIn](https://www.linkedin.com/in/rodrigorey2005/)",
    "- [YouTube](https://www.youtube.com/@rodrigorey9706)",
    "",
    "## Optional",
    "",
    ...getProjects("en").map((project) => `- [${project.title} (English)](${abs(project.href)}): ${project.summary}`),
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
