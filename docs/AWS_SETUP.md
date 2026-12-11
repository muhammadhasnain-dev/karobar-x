# AWS Bedrock Setup Guide for Karobar X

This guide sets up least-privilege Amazon Bedrock access in **Sydney (`ap-southeast-2`)** for the Karobar X backend (`app/ai_bedrock.py`).

> **Security Rules**
> - Never grant `AdministratorAccess` to the application IAM user.
> - Store AWS credentials **only** in `backend/.env` (which is gitignored).
> - Never put AWS keys or `VITE_AWS_*` variables in `frontend/`.

---

## 1. Enable Bedrock Model Access in `ap-southeast-2`

1. Sign in to the AWS Management Console and switch the region selector (top right) to **Asia Pacific (Sydney) `ap-southeast-2`**.
2. Open **Amazon Bedrock** -> **Model access** (left sidebar under *Bedrock configurations*).
3. Click **Modify model access** (or **Enable specific models**).
4. Request access to your target model (recommended fast, low-cost JSON parser):
   - **Anthropic Claude 3.5 Haiku** (`anthropic.claude-3-5-haiku-20241022-v1:0`)
   - *(Optional fallback)* **Amazon Nova Lite** (`amazon.nova-lite-v1:0`)
5. Wait until the status shows **Access granted**.

---

## 2. Create a Least-Privilege IAM Policy

Create a custom IAM policy named `KarobarXBedrockInvokeOnly` with **only** `bedrock:InvokeModel` and `bedrock:Converse`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "KarobarXBedrockConverseOnly",
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel",
        "bedrock:Converse"
      ],
      "Resource": [
        "arn:aws:bedrock:ap-southeast-2::foundation-model/anthropic.claude-3-5-haiku-20241022-v1:0",
        "arn:aws:bedrock:ap-southeast-2::foundation-model/amazon.nova-lite-v1:0"
      ]
    }
  ]
}
```

*(If using an inference profile ARN, add `"arn:aws:bedrock:ap-southeast-2:<ACCOUNT_ID>:inference-profile/*"` to `Resource`.)*

---

## 3. Attach Policy to a Dedicated App IAM User

1. In **IAM** -> **Users**, create a dedicated user: `karobarx-bedrock-app` (no console access required).
2. Under **Permissions**, select **Attach policies directly** and attach `KarobarXBedrockInvokeOnly`.
3. Open the user -> **Security credentials** -> **Create access key** -> choose **Local code**.
4. Copy the `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` once.

---

## 4. Configure `backend/.env`

Copy `backend/.env.example` to `backend/.env` and fill in your credentials:

```env
AWS_REGION=ap-southeast-2
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
BEDROCK_MODEL_ID=anthropic.claude-3-5-haiku-20241022-v1:0
AI_MODE=auto
```

Confirm `.gitignore` ignores `backend/.env` before committing anything (`git status` should never list `.env`).

---

## 5. Run the Bedrock Smoke Test

From `backend/` (with your virtual environment activated):

```bash
python scripts/bedrock_smoke_test.py
```

Expected output:

```text
[OK] Bedrock Converse succeeded in ap-southeast-2
Model: anthropic.claude-3-5-haiku-20241022-v1:0
Latency: 780 ms
Response preview: ...
```

---

## 6. Troubleshooting

- **`AccessDeniedException` on `bedrock:Converse`**: Verify the IAM policy is attached to the user matching `AWS_ACCESS_KEY_ID` and that the model ID in `.env` matches the ARN in the policy.
- **`ValidationException` / model not enabled**: Confirm you requested model access in **`ap-southeast-2`** (not `us-east-1`).
- **Missing keys during local dev**: The backend automatically stays healthy in `local_fallback` mode and shows `"AI: Local fallback"` in the Proof-of-AI strip until keys are added.
