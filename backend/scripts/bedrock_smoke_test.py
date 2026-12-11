"""Standalone Amazon Bedrock smoke test for Karobar X (ap-southeast-2).

Verifies that AWS credentials in backend/.env have least-privilege access to
bedrock:Converse against the configured model ID.

Usage (from backend/):
    python scripts/bedrock_smoke_test.py
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def main() -> int:
    region = os.getenv("AWS_REGION", "ap-southeast-2")
    model_id = os.getenv("BEDROCK_MODEL_ID", "anthropic.claude-3-5-haiku-20241022-v1:0")
    access_key = os.getenv("AWS_ACCESS_KEY_ID", "").strip()
    secret_key = os.getenv("AWS_SECRET_ACCESS_KEY", "").strip()

    if not access_key or not secret_key:
        print(
            "[ERROR] AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY is missing.\n"
            "Copy backend/.env.example to backend/.env and add your least-privilege IAM keys."
        )
        return 1

    try:
        import boto3
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError:
        print("[ERROR] boto3 is not installed. Run: pip install -r requirements.txt")
        return 1

    client = boto3.client("bedrock-runtime", region_name=region)
    start_ns = time.perf_counter_ns()

    try:
        response = client.converse(
            modelId=model_id,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "text": (
                                "Reply with a single JSON object {\"ok\": true, \"lang\": \"roman_ur\"} "
                                "for the Pakistani shop message: '2 kilo cheeni bhej dein'."
                            )
                        }
                    ],
                }
            ],
            inferenceConfig={"maxTokens": 80, "temperature": 0.0},
        )
    except (ClientError, BotoCoreError) as exc:
        print(f"[FAIL] Bedrock Converse call failed in {region} ({model_id}):\n{exc}")
        return 2

    elapsed_ms = int((time.perf_counter_ns() - start_ns) / 1_000_000)
    output_text = ""
    try:
        content_blocks = response["output"]["message"]["content"]
        output_text = " ".join(block.get("text", "") for block in content_blocks).strip()
    except (KeyError, TypeError):
        output_text = str(response)

    print(f"[OK] Bedrock Converse succeeded in {region}")
    print(f"Model: {model_id}")
    print(f"Latency: {elapsed_ms} ms")
    print(f"Response preview: {output_text[:200]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
