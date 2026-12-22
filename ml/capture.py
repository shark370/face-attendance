"""
Face Capture Script
Captures face images from webcam for training the recognition model.
Uses OpenCV with Haar Cascade for face detection.
"""

import cv2
import os

def main():
    # Get person name
    person_name = input("Enter person name: ").strip()
    if not person_name:
        print("Error: Name cannot be empty")
        return
    
    # Create dataset directory
    dataset_path = os.path.join(os.path.dirname(__file__), "..", "dataset", person_name)
    os.makedirs(dataset_path, exist_ok=True)
    
    # Load Haar Cascade for face detection
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    face_cascade = cv2.CascadeClassifier(cascade_path)
    
    # Open webcam
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("Error: Could not open webcam")
        return
    
    print(f"Capturing faces for '{person_name}'...")
    print("Press 'q' to quit early, 'c' to capture manually")
    print("Position your face in the frame. Images will be captured automatically.")
    
    count = 0
    target_count = 30
    frame_skip = 0
    
    while count < target_count:
        ret, frame = cap.read()
        if not ret:
            print("Error: Could not read frame")
            break
        
        # Convert to grayscale for detection
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        
        # Detect faces
        faces = face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(100, 100)
        )
        
        # Draw rectangles around detected faces
        for (x, y, w, h) in faces:
            cv2.rectangle(frame, (x, y), (x+w, y+h), (0, 255, 0), 2)
        
        # Display info on frame
        cv2.putText(frame, f"Captured: {count}/{target_count}", (10, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 0), 2)
        cv2.putText(frame, "Press 'q' to quit", (10, 60),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
        
        cv2.imshow("Face Capture", frame)
        
        # Auto-capture every few frames when face is detected
        frame_skip += 1
        if len(faces) == 1 and frame_skip >= 10:
            x, y, w, h = faces[0]
            # Crop face region from grayscale
            face_roi = gray[y:y+h, x:x+w]
            # Resize to standard size
            face_roi = cv2.resize(face_roi, (200, 200))
            
            count += 1
            img_path = os.path.join(dataset_path, f"img{count}.jpg")
            cv2.imwrite(img_path, face_roi)
            print(f"Saved: {img_path}")
            frame_skip = 0
        
        # Handle key presses
        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            print("Capture cancelled by user")
            break
        elif key == ord('c') and len(faces) == 1:
            # Manual capture
            x, y, w, h = faces[0]
            face_roi = gray[y:y+h, x:x+w]
            face_roi = cv2.resize(face_roi, (200, 200))
            count += 1
            img_path = os.path.join(dataset_path, f"img{count}.jpg")
            cv2.imwrite(img_path, face_roi)
            print(f"Saved (manual): {img_path}")
    
    cap.release()
    cv2.destroyAllWindows()
    
    print(f"\nCapture complete! {count} images saved to: {dataset_path}")
    if count < 20:
        print("WARNING: Less than 20 images captured. Recognition may be less accurate.")

if __name__ == "__main__":
    main()
