import { Link } from "react-router-dom";

const ResearcherNotFound = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-researcher-background">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4 text-researcher-primary">404</h1>
        <p className="text-xl text-gray-600 mb-4">Oops! Page not found</p>
        <Link to="/researcher" className="text-researcher-primary hover:underline">
          Return to Researcher Home
        </Link>
      </div>
    </div>
  );
};

export default ResearcherNotFound;

