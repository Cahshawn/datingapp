-- Optional seed data
INSERT INTO users (email, password_hash) VALUES
('alice@example.com', '$2b$10$K3bO7v6Z9WbXyq0Z.3zSzu4nF1oZsXJ8tVnQSRNg9s3bQz5lS3j6a'), -- "password123"
('bob@example.com',   '$2b$10$K3bO7v6Z9WbXyq0Z.3zSzu4nF1oZsXJ8tVnQSRNg9s3bQz5lS3j6a');

INSERT INTO profiles (user_id, display_name, bio, age, gender, interests, photo_url, location) VALUES
(1, 'Alice', 'Coffee lover, hikes on weekends.', 26, 'female', JSON_ARRAY('hiking','coffee','movies'), 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce', 'Nairobi'),
(2, 'Bob', 'Tech enthusiast and foodie.', 28, 'male', JSON_ARRAY('coding','food','travel'), 'https://images.unsplash.com/photo-1527980965255-d3b416303d12', 'Nairobi');
