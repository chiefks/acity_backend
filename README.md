# ACITY CONNECT – Backend

Smart Campus Marketplace API

---

## Project Overview

This backend provides RESTful APIs for the ACITY CONNECT platform. It handles user authentication, listings management, messaging, and admin moderation.

---

## Tech Stack

* Node.js
* Express.js
* PostgreSQL
* JSON Web Tokens (JWT)

---

## Features

### Authentication

* User registration and login
* Restriction to institutional email domains (e.g., @acity.edu)
* Password hashing

### User Management

* Update user profile
* Store skills offered and skills needed

### Listings

* Create listings (items or skills)
* Retrieve all listings
* Update listing status (Available, Sold, Swapped)

### Messaging

* Send messages between users
* Store communication data

### Admin Features

* Moderate listings
* Remove inappropriate content

---

## Project Structure

```bash
acity-connect-backend/
│
├── server.js
├── package.json
├── .env
│
├── config/
│   └── db.js
│
├── routes/
│   └── auth.js
│
├── controllers/
├── models/
├── middleware/
```

---

## Installation

### 1. Clone Repository

```bash
git clone https://github.com/your-username/acity-connect-backend.git
cd acity-connect-backend
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Environment Variables

Create a `.env` file:

```env
PORT=5000
DATABASE_URL=your_postgresql_connection
JWT_SECRET=your_secret_key
```

### 4. Run Server

```bash
node server.js
```

Server runs at:
http://localhost:5000

---

## API Endpoints

### Authentication

* POST `/api/auth/register`
* POST `/api/auth/login`

### Listings

* GET `/api/listings`
* POST `/api/listings`

### Profile

* PUT `/api/users/profile`

### Messaging

* POST `/api/messages`

---

## Test Credentials

Email: [test@acity.edu](mailto:test@acity.edu)
Password: 123456

---

## Deployment

Backend hosted on Render
Add your live link here

---

## Notes

* Ensure PostgreSQL is running
* Verify DATABASE_URL is correct
* Backend must be running before frontend

---

## Author

Your Name

---

## License

Academic Project
