FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends git libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.8.0 torchvision==0.23.0 \
    && pip install --no-cache-dir -r requirements.txt
RUN pip install --no-cache-dir transformers==4.57.6
RUN pip install --no-cache-dir zxing-cpp==3.0.0 paddlepaddle==3.2.2 paddleocr==3.4.0
COPY worker.py parcel_crop.py parcel_ocr.py ./
ENV VISION_HOST=0.0.0.0 TORCH_HOME=/models HF_HOME=/models/huggingface PARCEL_CROP_CACHE=/crops
ENV PADDLE_PDX_CACHE_HOME=/models/paddlex PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True
CMD ["python", "-u", "worker.py"]
