/** Compact profile distilled once from CV 26a/26b (Germany) and 26c (Ireland).
 * The full PDFs stay in the local git-ignored .private directory. This object is
 * only used to seed the Sheets profile once; normal searches read Sheets.
 */
export const INITIAL_CANDIDATE_PROFILE = {
  schemaVersion: 1,
  updatedFrom: ["26a", "26b", "26c"],
  countryProfiles: {
    germany: {
      resumeVersions: ["26a", "26b"],
      languages: { English: "C1", German: "B1; targeting B2 by March 2027", Bengali: "Native", Hindi: "Conversational" },
      availability: "Full-time from March 2027",
      workAuthorizationNote: "CV states Germany study residence permit and eligibility to work after graduation; do not infer details beyond the CV."
    },
    ireland: {
      resumeVersions: ["26c"],
      languages: { English: "C1", German: "B1", Bengali: "Native", Hindi: "Conversational" },
      availability: "Full-time from March 2027"
    }
  },
  targetRoles: [
    "Applied AI Engineer", "AI Engineer", "LLM Engineer", "NLP Engineer", "Machine Learning Engineer",
    "Data Engineer", "Data Platform Engineer", "Research Engineer", "Software Engineer, AI"
  ],
  experienceSummary: "Over six years across data engineering, software engineering, regulated data platforms, and applied AI. Current M.Sc. Artificial Intelligence and Robotics at University of Technology Nuremberg; full-time availability from March 2027.",
  achievements: [
    { area: "Applied AI", versions: ["26a", "26b", "26c"], facts: ["Fine-tuned Gemma 4 12B with 4-bit QLoRA on NVIDIA A100 GPUs.", "Built a course-grounded FAISS RAG pipeline with source citations and FastAPI endpoints; pilot with 50+ students reached 75% satisfaction."] },
    { area: "LLM research", versions: ["26a", "26b", "26c"], facts: ["Master's thesis evaluates English-pivot translation for Bengali LLM reasoning across five benchmarks and designs a learned routing approach.", "Preliminary result: 35.55 percentage-point gain on Belebele with Tiny Aya Fire.", "Compared a learned router across Gemma, Qwen, Aya, and Claude Haiku against five baselines."] },
    { area: "Data engineering", versions: ["26a", "26b", "26c"], facts: ["Built Python Cloud Composer DAGs moving SAP ECC/S/4HANA data into BigQuery CDC tables.", "Optimized queries over about 100 GB of shipment data, reducing runtime 30% and cost 25%.", "Built Looker dashboards for shipment and customer drill-downs."] },
    { area: "Data governance", versions: ["26a", "26b", "26c"], facts: ["Built Python/PySpark workflows and Solidatus lineage models for HSBC restricted banking data, increasing mapped data-flow coverage about 30%.", "Added validation for controlled, audit-ready lineage metadata."] },
    { area: "Healthcare software", versions: ["26a", "26b", "26c"], facts: ["Built a HIPAA-compliant de-identification platform using Scala, Spark, and Play Framework.", "Implemented pseudonymization, redaction, PDF/HL7 OCR ingestion, API security, Azure IAM, and PostgreSQL storage."] },
    { area: "Matching and automation", versions: ["26a", "26b", "26c"], facts: ["Built a Python staffing system matching 200,000+ resources to 1,000+ client projects.", "Automated staffing alerts and reduced staffing overhead 40%."] },
    { area: "Computer vision and edge AI", versions: ["26a", "26b", "26c"], facts: ["Trained a weakly supervised CNN on 70,000+ BDD100K samples for adaptive bike-light control.", "Reached 93.99% test accuracy and 20.4 ms inference (49 FPS) on Raspberry Pi 5; integrated ESP32-CAM and GPIO relay control."] }
  ],
  skills: [
    "Python", "SQL", "PyTorch", "Hugging Face", "LLMs", "NLP", "RAG", "FAISS", "PEFT", "LoRA", "QLoRA",
    "Apache Spark", "PySpark", "BigQuery", "Google Cloud Platform", "Cloud Composer", "Apache Airflow",
    "SAP ECC", "SAP S/4HANA", "FastAPI", "Scala", "Play Framework", "PostgreSQL", "Looker", "Solidatus",
    "REST APIs", "HL7", "OCR", "Data lineage", "Data validation", "Computer vision", "OpenCV", "Raspberry Pi", "ESP32", "Docker (basic)", "Linux", "Git"
  ],
  education: [
    { degree: "M.Sc. Artificial Intelligence and Robotics", institution: "University of Technology Nuremberg", dates: "October 2024–present", grade: "Current grade 1.7" },
    { degree: "B.Tech Electrical Engineering", institution: "West Bengal University of Technology", dates: "August 2014–July 2018", grade: "2.0 German-scale equivalent" }
  ],
  certifications: ["Google Cloud Certified: Associate Cloud Engineer (valid through September 2027)", "Google Cloud Certified: Cloud Digital Leader (valid through September 2027)"],
  searchTerms: ["AI engineer", "LLM engineer", "NLP engineer", "data engineer", "machine learning engineer", "research engineer"]
} as const;
