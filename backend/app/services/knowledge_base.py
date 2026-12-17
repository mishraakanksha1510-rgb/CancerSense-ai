"""
Curated, grounded knowledge base for CancerSense Assistant.

Rules for editing:
- Every entry must cite at least one real, verifiable source.
- Medical content stays general and educational (awareness / screening concepts).
- No diagnosis, prognosis, treatment or dosing advice.
- Project-specific numbers are NOT written here; they are injected at runtime from
  models/metadata.json and models/metrics.json so they always match the trained models.
"""

SOURCES = {
    "uci_wdbc": {"title": "UCI Machine Learning Repository - Breast Cancer Wisconsin (Diagnostic)",
                 "url": "https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic"},
    "street1993": {"title": "Street, Wolberg & Mangasarian (1993). Nuclear feature extraction for breast tumor "
                            "diagnosis. Proc. SPIE 1905, Biomedical Image Processing and Biomedical Visualization.",
                   "url": "https://doi.org/10.1117/12.148698"},
    "lundberg2017": {"title": "Lundberg & Lee (2017). A Unified Approach to Interpreting Model Predictions. NeurIPS.",
                     "url": "https://arxiv.org/abs/1705.07874"},
    "shap_docs": {"title": "SHAP documentation", "url": "https://shap.readthedocs.io/"},
    "sklearn_eval": {"title": "scikit-learn User Guide - Metrics and scoring",
                     "url": "https://scikit-learn.org/stable/modules/model_evaluation.html"},
    "sklearn_calib": {"title": "scikit-learn User Guide - Probability calibration",
                      "url": "https://scikit-learn.org/stable/modules/calibration.html"},
    "sklearn_models": {"title": "scikit-learn User Guide - Supervised learning",
                       "url": "https://scikit-learn.org/stable/supervised_learning.html"},
    "platt1999": {"title": "Platt (1999). Probabilistic Outputs for Support Vector Machines and Comparisons to "
                           "Regularized Likelihood Methods. Advances in Large Margin Classifiers.",
                  "url": "https://scikit-learn.org/stable/modules/calibration.html#sigmoid"},
    "who_bc": {"title": "World Health Organization - Breast cancer fact sheet",
               "url": "https://www.who.int/news-room/fact-sheets/detail/breast-cancer"},
    "nci_bc": {"title": "U.S. National Cancer Institute - Breast Cancer",
               "url": "https://www.cancer.gov/types/breast"},
    "nci_screening": {"title": "U.S. National Cancer Institute - Breast Cancer Screening (PDQ)",
                      "url": "https://www.cancer.gov/types/breast/patient/breast-screening-pdq"},
    "cdc_bc": {"title": "U.S. Centers for Disease Control and Prevention - Breast Cancer",
               "url": "https://www.cdc.gov/breast-cancer/"},
    "nci_dict": {"title": "NCI Dictionary of Cancer Terms",
                 "url": "https://www.cancer.gov/publications/dictionaries/cancer-terms"},
}

ENTRIES = [
    {
        "id": "about", "title": "What is CancerSense AI?",
        "keywords": "about project cancersense what is this app purpose prototype disclaimer who are you assistant help",
        "text": ("CancerSense AI is an educational research prototype ('Don't Just Predict. Explain.'). It trains "
                 "machine-learning models on the public UCI Wisconsin Diagnostic Breast Cancer (WDBC) dataset and "
                 "shows how they reach a research classification (Benign or Malignant pattern), how uncertain they "
                 "are, and which measurements influenced them. It is NOT a medical device, is not clinically "
                 "validated, and cannot diagnose cancer. I am CancerSense Assistant: I explain the dataset, the "
                 "models, the metrics, SHAP explanations, uncertainty, and general breast-health awareness topics."),
        "sources": ["uci_wdbc"],
    },
    {
        "id": "benign_malignant", "title": "Benign vs. malignant",
        "keywords": "benign malignant difference meaning tumor tumour cancerous non-cancerous spread label B M",
        "text": ("A benign tumour is an abnormal growth that is not cancer: it does not invade nearby tissue or "
                 "spread to other parts of the body. A malignant tumour is cancerous: its cells can invade nearby "
                 "tissue and spread (metastasise). In the WDBC dataset each sample carries the label B (benign) or "
                 "M (malignant), established by the original researchers from clinical follow-up/pathology. "
                 "CancerSense AI encodes B as 0 and M as 1. A model output of 'Malignant' means the measurements "
                 "resemble malignant samples in this dataset - it is a research classification, not a diagnosis."),
        "sources": ["nci_dict", "uci_wdbc"],
    },
    {
        "id": "wdbc_dataset", "title": "The WDBC dataset",
        "keywords": "dataset wdbc wisconsin uci data samples 569 source where data come from how many patients images",
        "text": ("The Breast Cancer Wisconsin (Diagnostic) dataset (WDBC) from the UCI Machine Learning Repository "
                 "contains 569 samples: 357 benign and 212 malignant. Each sample has an ID, a diagnosis (B/M) and "
                 "30 numeric features computed from a digitised image of a fine-needle aspirate (FNA) of a breast "
                 "mass. The features describe characteristics of the cell nuclei visible in the image. The data were "
                 "collected at the University of Wisconsin and published by Wolberg, Street and Mangasarian in the "
                 "1990s. Because it is a small, single-source historical dataset, models trained on it may not "
                 "generalise to other hospitals, imaging equipment or populations."),
        "sources": ["uci_wdbc", "street1993"],
    },
    {
        "id": "wdbc_features", "title": "The 30 WDBC features",
        "keywords": ("features feature 30 radius texture perimeter area smoothness compactness concavity concave "
                     "points symmetry fractal dimension mean se standard error worst input values measurements nuclei"),
        "text": ("Ten properties are measured for the cell nuclei in each image: radius (mean distance from centre "
                 "to the perimeter), texture (standard deviation of grey-scale values), perimeter, area, smoothness "
                 "(local variation in radius lengths), compactness (perimeter^2 / area - 1.0), concavity (severity "
                 "of concave portions of the contour), concave points (number of concave portions of the contour), "
                 "symmetry, and fractal dimension ('coastline approximation' - 1). For each property three values are "
                 "recorded across the nuclei in the image: the mean, the standard error (se), and the 'worst' "
                 "(mean of the three largest values). That gives 3 x 10 = 30 features, always in the order "
                 "mean (10), se (10), worst (10). Some concavity / concave-point values are exactly 0 when no concave "
                 "regions were found."),
        "sources": ["uci_wdbc", "street1993"],
    },
    {
        "id": "fna", "title": "Fine-needle aspiration (FNA)",
        "keywords": "fna fine needle aspiration aspirate biopsy cells sample procedure how measured slide microscope",
        "text": ("Fine-needle aspiration is a type of biopsy in which a thin needle is used to remove cells or fluid "
                 "from a lump so they can be examined under a microscope. In the WDBC study, images of FNA samples "
                 "were digitised and the outlines of cell nuclei were traced to compute the 30 features. "
                 "Interpreting a real biopsy is the job of qualified pathologists and clinicians."),
        "sources": ["nci_dict", "street1993"],
    },
    {
        "id": "ml_overview", "title": "How the machine-learning models work",
        "keywords": "machine learning how does model work ai train training test split learn predict classification algorithm",
        "text": ("The models learn a mapping from the 30 measurements to the B/M label from examples. The data are "
                 "split once into a training set (80%) and a held-out test set (20%), stratified so both keep the same "
                 "benign/malignant ratio. Everything - scaling, hyper-parameter tuning with 5-fold cross-validation, "
                 "model selection, probability calibration and the uncertainty threshold - uses training data only. "
                 "The test set was first used for the final evaluation of the models. It was later inspected to "
                 "analyse errors, which led to adding a 'second-opinion' warning, so the test results for that warning "
                 "are not independent evidence and the test metrics should be read as somewhat optimistic. Feature scaling "
                 "(StandardScaler) is done inside a scikit-learn Pipeline so information from validation folds cannot "
                 "leak into training. Models are trained once and saved; the API never retrains on a request."),
        "sources": ["sklearn_models", "sklearn_eval"],
    },
    {
        "id": "logistic_regression", "title": "Logistic Regression",
        "keywords": "logistic regression linear model coefficients log odds",
        "text": ("Logistic Regression computes a weighted sum of the (standardised) features and passes it through a "
                 "sigmoid function to produce a probability. Each weight shows how strongly, and in which direction, "
                 "a feature moves the log-odds of 'malignant'. It is simple and highly interpretable, but it can only "
                 "draw a linear decision boundary in feature space."),
        "sources": ["sklearn_models"],
    },
    {
        "id": "random_forest", "title": "Random Forest",
        "keywords": "random forest decision trees ensemble trees bagging",
        "text": ("A Random Forest trains many decision trees on random subsets of the training samples and features, "
                 "then averages their votes. It captures non-linear relationships and interactions without needing "
                 "feature scaling. Its raw vote fractions are often poorly calibrated, so CancerSense AI calibrates "
                 "them before reporting a probability."),
        "sources": ["sklearn_models"],
    },
    {
        "id": "svm", "title": "Support Vector Machine (SVM)",
        "keywords": "svm support vector machine rbf kernel margin hyperplane",
        "text": ("A Support Vector Machine finds the boundary that separates the classes with the widest possible "
                 "margin. With an RBF (radial basis function) kernel the boundary can be curved. An SVM natively "
                 "outputs a signed distance from the boundary, not a probability, so CancerSense AI converts it to a "
                 "probability with Platt scaling fitted on out-of-fold training predictions."),
        "sources": ["sklearn_models", "platt1999"],
    },
    {
        "id": "metrics", "title": "Evaluation metrics explained",
        "keywords": ("metrics accuracy precision recall sensitivity specificity f1 score roc auc curve confusion matrix "
                     "true positive false positive true negative evaluation measure performance meaning"),
        "text": ("With 'malignant' as the positive class: Accuracy = share of all predictions that are correct. "
                 "Precision = of samples predicted malignant, the share truly malignant. Recall (sensitivity) = of "
                 "truly malignant samples, the share the model caught. Specificity = of truly benign samples, the "
                 "share correctly called benign. F1 = harmonic mean of precision and recall. ROC-AUC = probability "
                 "that a randomly chosen malignant sample gets a higher score than a randomly chosen benign one "
                 "(1.0 = perfect ranking, 0.5 = chance). The confusion matrix counts true negatives, false positives, "
                 "false negatives and true positives. Accuracy alone can hide poor recall when classes are imbalanced, "
                 "which is why several metrics are reported."),
        "sources": ["sklearn_eval"],
    },
    {
        "id": "false_negatives", "title": "Why false negatives matter",
        "keywords": "false negative missed cancer miss malignant dangerous error types false positive cost",
        "text": ("A false negative is a malignant sample the model calls benign; a false positive is a benign sample "
                 "called malignant. In a screening or diagnostic context a false negative can delay care, so recall "
                 "(sensitivity) is weighted heavily when CancerSense AI selects its primary model. A false positive "
                 "can cause anxiety and unnecessary procedures, so specificity matters too. No model here has zero "
                 "false negatives, and some of its mistakes are made with apparently high probability, which is one "
                 "reason the outputs must never replace clinical assessment."),
        "sources": ["sklearn_eval"],
    },
    {
        "id": "shap", "title": "SHAP explanations",
        "keywords": ("what is shap shap shap values explanation explain feature contribution importance why prediction shapley values "
                     "positive negative push chart bar waterfall base value"),
        "text": ("SHAP (SHapley Additive exPlanations) splits a model's output for one sample into contributions from "
                 "each feature, based on Shapley values from cooperative game theory. The contributions add up: "
                 "base value + sum of SHAP values = the model's raw output for that sample. A positive SHAP value "
                 "means the feature pushed the output toward Malignant; a negative value pushed it toward Benign. "
                 "CancerSense AI uses an exact LinearExplainer for Logistic Regression, an exact TreeExplainer for the "
                 "Random Forest and a sampling-based KernelExplainer for the SVM. Global importance is the average "
                 "absolute SHAP value over training samples."),
        "sources": ["lundberg2017", "shap_docs"],
    },
    {
        "id": "shap_limits", "title": "Limits of SHAP: correlation is not causation",
        "keywords": "limitation limitations causation correlation cause causes correlated features trust explanation reliable",
        "text": ("SHAP explains how the model uses its inputs, not what happens biologically. A feature with a large "
                 "SHAP value is influential for this model; that does not mean it causes cancer. Many WDBC features "
                 "are strongly correlated (radius, perimeter and area measure closely related things), so credit can "
                 "be divided between them in ways that look arbitrary, and different models can rank features "
                 "differently while making the same prediction. KernelExplainer values for the SVM are approximations."),
        "sources": ["lundberg2017", "shap_docs"],
    },
    {
        "id": "calibration", "title": "Probability vs. confidence (calibration)",
        "keywords": ("probability calibrated calibration confidence percent percentage trust score sure certain "
                     "platt scaling how sure"),
        "text": ("CancerSense AI reports a calibrated probability: among training cases that received a similar model "
                 "score, roughly that fraction were malignant. Calibration was fitted with Platt scaling on "
                 "out-of-fold training predictions, never on the test set. This probability is a property of the "
                 "model on the WDBC data - it is not a medically validated risk, not a 'trust score', and not a "
                 "statement of certainty about an individual. A 0.95 does not mean '95% chance this person has "
                 "cancer'."),
        "sources": ["sklearn_calib", "platt1999"],
    },
    {
        "id": "ood", "title": "Out-of-distribution (unusual input) warnings",
        "keywords": "out of distribution ood unusual input outside range strange values warning extrapolation mahalanobis",
        "text": ("Models are only reliable for inputs similar to their training data. CancerSense AI checks whether "
                 "each value lies within the range seen in the 455 training samples, flags values in the outer 1% "
                 "tails, and computes a multivariate (Mahalanobis) distance to detect unusual combinations of values. "
                 "If the input looks unusual, the prediction is flagged as potentially unreliable. This check cannot "
                 "catch every problem - for example, measurements from a different imaging protocol or data-entry "
                 "errors that stay within range will pass."),
        "sources": ["sklearn_models"],
    },
    {
        "id": "comparison", "title": "Multi-model comparison and agreement",
        "keywords": "compare models comparison agree disagree agreement disagreement consensus three models vote",
        "text": ("The same input is scored by Logistic Regression, Random Forest and SVM. If they disagree, the sample "
                 "should be treated as uncertain. Agreement is NOT proof of correctness: all three learned from the "
                 "same 455 training samples and can make the same mistake with high probability."),
        "sources": ["sklearn_models"],
    },
    {
        "id": "limitations", "title": "Limitations of CancerSense AI",
        "keywords": "limitations limits weakness clinically validated can i trust use on real patients bias generalise",
        "text": ("Key limitations: (1) trained on 569 historical samples from one institution; (2) test metrics come "
                 "from only 114 samples, so they have wide uncertainty; (3) not validated prospectively or "
                 "clinically; (4) inputs are pre-computed image features, not raw images or clinical history; "
                 "(5) probabilities and uncertainty bands may not transfer to other populations or equipment; "
                 "(6) SHAP explains model behaviour, not biology. It must not be used for medical decisions."),
        "sources": ["uci_wdbc"],
    },
    {
        "id": "bc_overview", "title": "Breast cancer - general facts",
        "keywords": "breast cancer what is common how common statistics women men worldwide facts",
        "text": ("Breast cancer is a disease in which abnormal breast cells grow out of control and form tumours. "
                 "According to the World Health Organization, it is one of the most common cancers worldwide; WHO "
                 "reports about 2.3 million women diagnosed and about 670,000 deaths globally in 2022. It can also "
                 "occur in men, though much less often. Outcomes are generally better when it is found early and "
                 "treated by qualified professionals. For current figures, consult the WHO and national cancer "
                 "agencies directly."),
        "sources": ["who_bc", "nci_bc"],
    },
    {
        "id": "bc_signs", "title": "Breast changes to be aware of",
        "keywords": "symptoms signs lump change warning breast awareness notice look for pain nipple skin",
        "text": ("Health agencies list changes that should be checked by a healthcare provider, such as a new lump "
                 "or thickening in the breast or underarm, a change in breast size or shape, dimpling or puckering "
                 "of the skin, redness or scaliness, a nipple turning inward, or nipple discharge other than breast "
                 "milk. Many breast changes are not cancer, but only a clinician can evaluate them. Anyone who "
                 "notices a change should contact a doctor rather than rely on an online tool."),
        "sources": ["cdc_bc", "who_bc"],
    },
    {
        "id": "bc_screening", "title": "Breast cancer screening",
        "keywords": "screening mammogram mammography check up early detection test when how often age guideline",
        "text": ("Screening means checking for cancer in people without symptoms. Mammography (a breast X-ray) is "
                 "the main screening test used by health systems. Recommended starting ages and intervals differ "
                 "between countries and organisations and depend on personal risk, and they are updated over time, "
                 "so individuals should follow their national guidance and discuss a plan with a healthcare "
                 "provider. Screening is different from diagnosis: an abnormal screen is followed by further tests "
                 "such as additional imaging and biopsy."),
        "sources": ["nci_screening", "cdc_bc"],
    },
    {
        "id": "bc_risk", "title": "Breast cancer risk factors",
        "keywords": "risk factors cause causes risk family history genetics brca age alcohol obesity prevention prevent",
        "text": ("Factors associated with higher breast cancer risk include increasing age, a personal or family "
                 "history of breast cancer, inherited gene changes (for example in BRCA1 or BRCA2), dense breast "
                 "tissue, certain reproductive and hormonal factors, previous chest radiation, alcohol use, and being "
                 "overweight after menopause. Having a risk factor does not mean someone will develop breast cancer, "
                 "and many people who develop it have no known risk factors. A healthcare provider can assess "
                 "individual risk."),
        "sources": ["cdc_bc", "nci_bc", "who_bc"],
    },
    {
        "id": "bc_diagnosis", "title": "How breast cancer is actually diagnosed",
        "keywords": "diagnosis diagnosed confirm how doctors biopsy pathology tests ultrasound mri",
        "text": ("Diagnosis is made by clinicians using a combination of clinical examination, imaging (such as "
                 "diagnostic mammography, ultrasound or MRI) and, most importantly, a biopsy examined by a "
                 "pathologist. A machine-learning output like CancerSense AI's cannot replace any of these steps."),
        "sources": ["nci_bc"],
    },
]

SUGGESTED_QUESTIONS = [
    "What is the difference between benign and malignant?",
    "What do the 30 WDBC features mean?",
    "How do I read the SHAP chart?",
    "What is the difference between probability and confidence here?",
    "Why are false negatives important?",
    "How well do the models perform?",
    "What are the limitations of CancerSense AI?",
    "What is breast cancer screening?",
]
