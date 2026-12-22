"""
Model Training Script
Trains an LBPH (Local Binary Patterns Histograms) face recognizer.
Reads images from dataset folder and generates model.yml and labels.json.
"""

import cv2
import os
import json
import numpy as np

def main():
    # Paths
    script_dir = os.path.dirname(__file__)
    dataset_path = os.path.join(script_dir, "..", "dataset")
    model_path = os.path.join(script_dir, "model.yml")
    labels_path = os.path.join(script_dir, "labels.json")
    
    # Load Haar Cascade
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    face_cascade = cv2.CascadeClassifier(cascade_path)
    
    # Create LBPH recognizer
    recognizer = cv2.face.LBPHFaceRecognizer_create()
    
    faces = []
    labels = []
    label_map = {}
    current_label = 0
    
    print("Loading dataset...")
    
    # Check if dataset exists
    if not os.path.exists(dataset_path):
        print(f"Error: Dataset folder not found at {dataset_path}")
        return
    
    # Walk through dataset directory
    for person_name in os.listdir(dataset_path):
        person_path = os.path.join(dataset_path, person_name)
        
        if not os.path.isdir(person_path):
            continue
        
        print(f"Processing: {person_name}")
        label_map[current_label] = person_name
        
        image_count = 0
        for img_name in os.listdir(person_path):
            img_path = os.path.join(person_path, img_name)
            
            # Skip non-image files
            if not img_name.lower().endswith(('.jpg', '.jpeg', '.png')):
                continue
            
            # Read image in grayscale
            img = cv2.imread(img_path, cv2.IMREAD_GRAYSCALE)
            if img is None:
                print(f"  Warning: Could not read {img_name}")
                continue
            
            # Detect face (in case image is not pre-cropped)
            detected_faces = face_cascade.detectMultiScale(
                img,
                scaleFactor=1.1,
                minNeighbors=5,
                minSize=(50, 50)
            )
            
            if len(detected_faces) > 0:
                # Use detected face
                x, y, w, h = detected_faces[0]
                face_roi = img[y:y+h, x:x+w]
            else:
                # Assume entire image is face (pre-cropped)
                face_roi = img
            
            # Resize to standard size
            face_roi = cv2.resize(face_roi, (200, 200))
            
            faces.append(face_roi)
            labels.append(current_label)
            image_count += 1
        
        print(f"  Loaded {image_count} images for {person_name}")
        current_label += 1
    
    if len(faces) == 0:
        print("Error: No face images found in dataset!")
        return
    
    print(f"\nTotal: {len(faces)} images from {len(label_map)} person(s)")
    
    # Train the recognizer
    print("Training LBPH model...")
    recognizer.train(faces, np.array(labels))
    
    # Save the model
    recognizer.save(model_path)
    print(f"Model saved: {model_path}")
    
    # Save label mapping (convert int keys to string for JSON)
    label_map_str = {str(k): v for k, v in label_map.items()}
    with open(labels_path, 'w') as f:
        json.dump(label_map_str, f, indent=2)
    print(f"Labels saved: {labels_path}")
    
    print("\nTraining complete!")
    print("You can now run recognize.py to test the model.")

if __name__ == "__main__":
    main()
