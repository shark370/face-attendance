"""
Face Recognition Script
Performs real-time face recognition using trained LBPH model.
Outputs recognized name and confidence to STDOUT for piping to C attendance program.
"""

import cv2
import os
import json
import sys

def main():
    # Paths
    script_dir = os.path.dirname(__file__)
    model_path = os.path.join(script_dir, "model.yml")
    labels_path = os.path.join(script_dir, "labels.json")
    
    # Check if model exists
    if not os.path.exists(model_path):
        print("Error: model.yml not found. Run train.py first.", file=sys.stderr)
        sys.exit(1)
    
    if not os.path.exists(labels_path):
        print("Error: labels.json not found. Run train.py first.", file=sys.stderr)
        sys.exit(1)
    
    # Load the trained model
    recognizer = cv2.face.LBPHFaceRecognizer_create()
    recognizer.read(model_path)
    
    # Load label mapping
    with open(labels_path, 'r') as f:
        label_map = json.load(f)
    
    # Load Haar Cascade
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    face_cascade = cv2.CascadeClassifier(cascade_path)
    
    # Open webcam
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("Error: Could not open webcam", file=sys.stderr)
        sys.exit(1)
    
    print("Starting face recognition...", file=sys.stderr)
    print("Press 'q' to quit", file=sys.stderr)
    
    # Confidence threshold (lower = better match in LBPH)
    CONFIDENCE_THRESHOLD = 70
    
    # Track last recognition to avoid spam
    last_recognized = None
    recognition_cooldown = 0
    
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        
        # Convert to grayscale
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        
        # Detect faces
        faces = face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(100, 100)
        )
        
        for (x, y, w, h) in faces:
            # Extract face ROI
            face_roi = gray[y:y+h, x:x+w]
            face_roi = cv2.resize(face_roi, (200, 200))
            
            # Predict
            label, confidence = recognizer.predict(face_roi)
            
            # Get name from label
            name = label_map.get(str(label), "Unknown")
            
            # Draw rectangle
            if confidence < CONFIDENCE_THRESHOLD:
                # Recognized
                color = (0, 255, 0)  # Green
                text = f"{name} ({confidence:.1f})"
                
                # Output to STDOUT for C program (with cooldown)
                if recognition_cooldown == 0:
                    print(f"{name},{confidence:.1f}", flush=True)
                    last_recognized = name
                    recognition_cooldown = 30  # Wait 30 frames before next output
            else:
                # Unknown
                color = (0, 0, 255)  # Red
                text = f"Unknown ({confidence:.1f})"
            
            cv2.rectangle(frame, (x, y), (x+w, y+h), color, 2)
            cv2.putText(frame, text, (x, y-10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)
        
        # Decrease cooldown
        if recognition_cooldown > 0:
            recognition_cooldown -= 1
        
        # Display frame
        cv2.imshow("Face Recognition", frame)
        
        # Check for quit
        if cv2.waitKey(1) & 0xFF == ord('q'):
            break
    
    cap.release()
    cv2.destroyAllWindows()

if __name__ == "__main__":
    main()
